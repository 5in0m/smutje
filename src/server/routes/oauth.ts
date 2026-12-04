// OAuth for MCP over HTTP: metadata (RFC 9728, RFC 8414), registration (RFC 7591), consent with a session, token endpoint, connections; off without a public address; one log line per call without tokens, codes or names (ADR-052).
import { createRateLimit, type KeyRateLimit } from '../mcp/rate-limit.ts';
import {
  checkAuthorize,
  decideAuthorize,
  listGrants,
  registerClient,
  resourceOf,
  revokeGrant,
  type OAuthDeps,
  type OAuthFailure,
} from '../../app/oauth.ts';
import { exchangeCode, refreshToken } from '../../app/oauth-token.ts';
import { OAUTH_SCOPE, REGISTRATIONS_PER_HOUR } from '../../domain/auth/oauth.ts';
import { authorizeDecision, authorizeParams } from '../../domain/contract/oauth.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

export const OAUTH_MAX_BODY_BYTES = 8192;
export const PROTECTED_RESOURCE_PATH = '/.well-known/oauth-protected-resource';
export const MCP_RESOURCE_METADATA_PATH = `${PROTECTED_RESOURCE_PATH}/api/mcp`;
export const AUTHORIZATION_SERVER_PATH = '/.well-known/oauth-authorization-server';

const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const badRequest: ApiResponse = { status: 400, body: { error: 'invalid_request' } };

/** The issuer is the public address without `/` at the end. */
export const issuerOf = (publicUrl: string): string => publicUrl.replace(/\/+$/, '');

const failure = (result: OAuthFailure): ApiResponse => ({
  status: result.status,
  body:
    result.description === undefined
      ? { error: result.error }
      : { error: result.error, error_description: result.description },
});

export function oauthRoutes(options: {
  /** Undefined without `SMUTJE_PUBLIC_URL`: then OAuth is off. */
  deps: OAuthDeps | undefined;
  clock?: () => number;
  log?: (line: string) => void;
  registerLimit?: KeyRateLimit;
}): Route[] {
  const { deps } = options;
  const clock = options.clock ?? Date.now;
  const log = options.log ?? console.log;
  const registerLimit =
    options.registerLimit ?? createRateLimit({ max: REGISTRATIONS_PER_HOUR, windowMs: 3_600_000 });
  const logged = (action: string, status: string, response: ApiResponse): ApiResponse => {
    log(`oauth ${action} status=${status}`);
    return response;
  };

  /** Off without a public address; the consent and the connections only with a session per cookie. */
  const on =
    (run: (deps: OAuthDeps, request: ApiRequest) => ApiResponse) =>
    (request: ApiRequest): ApiResponse =>
      deps === undefined ? notFound : run(deps, request);
  const withSession =
    (
      run: (
        deps: OAuthDeps,
        owner: NonNullable<ApiRequest['session']>,
        request: ApiRequest,
      ) => ApiResponse,
    ) =>
    (request: ApiRequest): ApiResponse => {
      if (deps === undefined) return notFound;
      return request.session === undefined ? unauthorized : run(deps, request.session, request);
    };

  const protectedResource = on((d) => ({
    status: 200,
    body: {
      resource: resourceOf(d.issuer),
      authorization_servers: [d.issuer],
      scopes_supported: [OAUTH_SCOPE],
      bearer_methods_supported: ['header'],
      resource_name: 'Smutje',
    },
  }));
  const json = { kind: 'json', maxBytes: OAUTH_MAX_BODY_BYTES } as const;

  return [
    { method: 'GET', pattern: MCP_RESOURCE_METADATA_PATH, handler: protectedResource },
    { method: 'GET', pattern: PROTECTED_RESOURCE_PATH, handler: protectedResource },
    {
      method: 'GET',
      pattern: AUTHORIZATION_SERVER_PATH,
      handler: on((d) => ({
        status: 200,
        body: {
          issuer: d.issuer,
          authorization_endpoint: `${d.issuer}/oauth/authorize`,
          token_endpoint: `${d.issuer}/api/oauth/token`,
          registration_endpoint: `${d.issuer}/api/oauth/register`,
          response_types_supported: ['code'],
          grant_types_supported: ['authorization_code', 'refresh_token'],
          code_challenge_methods_supported: ['S256'],
          token_endpoint_auth_methods_supported: ['none'],
          scopes_supported: [OAUTH_SCOPE],
          authorization_response_iss_parameter_supported: true,
        },
      })),
    },
    {
      method: 'POST',
      pattern: '/api/oauth/register',
      body: {
        ...json,
        badJson: { status: 400, body: { error: 'invalid_client_metadata' } },
      },
      handler: on((d, request) => {
        const taken = registerLimit.take('register', clock());
        if (!taken.ok) {
          return logged('register', '429', {
            status: 429,
            body: { error: 'too-many-requests', retryAfterSeconds: taken.retryAfterS },
            headers: { 'Retry-After': String(taken.retryAfterS) },
          });
        }
        const result = registerClient(d, request.body);
        if (!result.ok) return logged('register', result.error, failure(result));
        return logged('register', 'ok', { status: 201, body: result.client });
      }),
    },
    {
      method: 'POST',
      pattern: '/api/oauth/authorize/check',
      body: json,
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        if (deps === undefined) return { status: 200, body: { ok: false, reason: 'off' } };
        const parsed = authorizeParams.safeParse(request.body);
        if (!parsed.success) return badRequest;
        return { status: 200, body: checkAuthorize(deps, request.session.accountId, parsed.data) };
      },
    },
    {
      method: 'POST',
      pattern: '/api/oauth/authorize',
      body: json,
      handler: withSession((d, owner, request) => {
        const parsed = authorizeDecision.safeParse(request.body);
        if (!parsed.success) return logged('authorize', 'invalid_request', badRequest);
        const { allow, ...params } = parsed.data;
        const result = decideAuthorize(d, owner.accountId, params, allow);
        if (!result.ok) {
          return logged('authorize', result.reason, {
            status: 400,
            body: { error: result.reason },
          });
        }
        const error = new URL(result.redirect).searchParams.get('error');
        const status = error ?? (allow ? 'allow' : 'deny');
        return logged('authorize', status, { status: 200, body: { redirect: result.redirect } });
      }),
    },
    {
      method: 'POST',
      pattern: '/api/oauth/token',
      body: { kind: 'form', maxBytes: OAUTH_MAX_BODY_BYTES },
      handler: on((d, request) => {
        const form = request.body as Readonly<Record<string, string>>;
        const grantType = form['grant_type'];
        const action = grantType === 'refresh_token' ? 'refresh' : 'token';
        if (grantType !== 'authorization_code' && grantType !== 'refresh_token') {
          const status = grantType === undefined ? 'invalid_request' : 'unsupported_grant_type';
          return logged(action, status, { status: 400, body: { error: status } });
        }
        const result =
          grantType === 'authorization_code' ? exchangeCode(d, form) : refreshToken(d, form);
        if (!result.ok) return logged(action, result.error, failure(result));
        return logged(action, 'ok', { status: 200, body: result.token });
      }),
    },
    {
      method: 'GET',
      pattern: '/api/oauth/grants',
      handler: withSession((d, owner) => ({
        status: 200,
        body: { grants: listGrants(d, owner) },
      })),
    },
    {
      method: 'DELETE',
      pattern: '/api/oauth/grants/:id',
      handler: withSession((d, owner, request) =>
        revokeGrant(d, owner, request.params['id'] ?? '').ok
          ? logged('revoke', 'ok', { status: 204 })
          : logged('revoke', 'not-found', notFound),
      ),
    },
  ];
}

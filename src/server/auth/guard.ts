// Wraps the API routes: foreign Origin on writes → 403; an Authorization header alone decides (API key or OAuth access token, rights from the template); else the session cookie, no session → 401, extended sessions get a fresh cookie; a 401 on MCP points to the OAuth metadata (ADR-004, ADR-032, ADR-052).
import type { ResolvedApiKey } from '../../app/api-keys.ts';
import type { Auth } from '../../app/auth.ts';
import type { ResolvedAccessToken } from '../../app/oauth-token.ts';
import { looksLikeApiKey, templateAllows } from '../../domain/auth/api-keys.ts';
import { looksLikeAccessToken, OAUTH_SCOPE } from '../../domain/auth/oauth.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';
import { isSecureRequest, readSessionToken, sessionCookie } from './session-cookie.ts';

export const PUBLIC_PATHS: readonly string[] = [
  '/api/health',
  '/api/setup',
  '/api/login',
  '/.well-known/oauth-protected-resource/api/mcp',
  '/.well-known/oauth-protected-resource',
  '/.well-known/oauth-authorization-server',
  '/api/oauth/register',
  '/api/oauth/token',
  // Google sends the browser back without our SameSite=Strict cookie; the one-time `state` binds it to the admin (T6, ADR-040).
  '/api/connections/google/callback',
];
/** The route whose 401 starts the sign-in of an assistant (RFC 9728). */
const MCP_PATH = '/api/mcp';

const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
/** Known but ended access token: the same answer, marked for `error="invalid_token"`. */
const expiredToken: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const forbidden: ApiResponse = { status: 403, body: { error: 'forbidden' } };
const BEARER = /^Bearer ([^\s]+)$/i;

/** True if `origin` is the server's own: same host as the request, or the public address. */
export function originAllowed(
  origin: string,
  host: string | undefined,
  publicUrl: string | undefined,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (publicUrl !== undefined && parsed.origin === new URL(publicUrl).origin) return true;
  return host !== undefined && parsed.host === host.toLowerCase();
}

/** The challenge on a 401 of MCP: where the metadata is and which scope to ask for (MCP „Authorization“, RFC 6750). */
export function mcpChallenge(publicUrl: string, expired: boolean): string {
  const issuer = publicUrl.replace(/\/+$/, '');
  const metadata = `resource_metadata="${issuer}/.well-known/oauth-protected-resource/api/mcp", scope="${OAUTH_SCOPE}"`;
  return expired ? `Bearer error="invalid_token", ${metadata}` : `Bearer ${metadata}`;
}

/** Signs in with the key or the OAuth access token in the header (or `?key=` on a `keyInQuery` route); the cookie does not count and is never set. */
async function withKey(
  route: Route,
  request: ApiRequest,
  token: string | undefined,
  resolvers: {
    resolveKey: (token: string) => ResolvedApiKey;
    resolveAccessToken: ((token: string) => ResolvedAccessToken) | undefined;
  },
): Promise<ApiResponse> {
  if (token === undefined) return unauthorized;
  let resolved: ResolvedAccessToken;
  if (looksLikeApiKey(token)) resolved = resolvers.resolveKey(token);
  else if (looksLikeAccessToken(token) && resolvers.resolveAccessToken !== undefined) {
    resolved = resolvers.resolveAccessToken(token);
  } else return unauthorized;
  if (!resolved.ok && resolved.reason === 'expired') return expiredToken;
  if (!resolved.ok && resolved.reason === 'locked') {
    return {
      status: 429,
      body: { error: 'too-many-attempts', retryAfterSeconds: resolved.retryAfterSeconds },
      headers: { 'Retry-After': String(resolved.retryAfterSeconds) },
    };
  }
  if (!resolved.ok) return unauthorized;
  if (route.scope === undefined || !templateAllows(resolved.template, route.scope)) {
    return forbidden;
  }
  const answer = await route.handler({
    ...request,
    session: {
      accountId: resolved.accountId,
      personId: resolved.personId,
      role: resolved.role,
      via: 'key',
      key: {
        id: resolved.keyId,
        name: resolved.keyName,
        hint: resolved.hint,
        template: resolved.template,
        ...(resolved.options !== undefined ? { options: resolved.options } : {}),
      },
    },
  });
  if (answer.headers?.['Set-Cookie'] === undefined) return answer;
  const headers = Object.fromEntries(
    Object.entries(answer.headers).filter(([name]) => name !== 'Set-Cookie'),
  );
  return { ...answer, headers };
}

export function guardRoutes(
  routes: readonly Route[],
  options: {
    auth: Auth;
    publicUrl: string | undefined;
    resolveKey: (token: string) => ResolvedApiKey;
    /** Only with a public address; without it an `smo_…` token is unknown (ADR-052). */
    resolveAccessToken?: (token: string) => ResolvedAccessToken;
  },
): Route[] {
  const { publicUrl } = options;
  const challenge = (answer: ApiResponse, route: Route): ApiResponse => {
    if (answer.status !== 401 || route.pattern !== MCP_PATH || publicUrl === undefined) {
      return answer;
    }
    const value = mcpChallenge(publicUrl, answer === expiredToken);
    return { ...answer, headers: { ...answer.headers, 'WWW-Authenticate': value } };
  };
  return routes.map((route) => ({
    ...route,
    handler: async (request): Promise<ApiResponse> =>
      challenge(await guarded(route, request), route),
  }));

  async function guarded(route: Route, request: ApiRequest): Promise<ApiResponse> {
    const origin = request.headers.origin;
    if (route.method !== 'GET' && origin !== undefined) {
      if (!originAllowed(origin, request.headers.host, options.publicUrl)) {
        return { status: 403, body: { error: 'bad-origin' } };
      }
    }
    if (PUBLIC_PATHS.includes(route.pattern)) return route.handler(request);

    const resolvers = {
      resolveKey: options.resolveKey,
      resolveAccessToken: options.resolveAccessToken,
    };
    if (route.keyInQuery === true) {
      // Only an API key in the address; a header or a cookie never signs in here (T2, ADR-023).
      if (request.headers.authorization !== undefined) return unauthorized;
      const key = request.query.get('key') ?? undefined;
      if (key === undefined || !looksLikeApiKey(key)) return unauthorized;
      return withKey(route, request, key, resolvers);
    }

    const authorization = request.headers.authorization;
    if (authorization !== undefined) {
      return withKey(route, request, BEARER.exec(authorization)?.[1], {
        resolveKey: options.resolveKey,
        resolveAccessToken: options.resolveAccessToken,
      });
    }

    const token = readSessionToken(request.headers);
    const resolved = token === undefined ? undefined : options.auth.resolveSession(token);
    if (token === undefined || resolved === undefined) return unauthorized;
    const { account } = resolved;
    const answer = await route.handler({
      ...request,
      session: {
        accountId: account.id,
        personId: account.personId,
        role: account.role,
        via: 'cookie',
      },
    });
    // A handler that sets its own cookie (logout) wins.
    if (!resolved.refreshed || answer.headers?.['Set-Cookie'] !== undefined) return answer;
    const secure = isSecureRequest(request.headers, options.publicUrl);
    return {
      ...answer,
      headers: { ...answer.headers, 'Set-Cookie': sessionCookie(token, secure) },
    };
  }
}

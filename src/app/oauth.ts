// Use cases of OAuth for MCP: register a client, check and decide the consent, list and revoke connections, prune; time, ids, randomness and hashing come in from outside (ADR-052).
import {
  CLIENT_PREFIX,
  CLIENT_UNUSED_HOURS,
  CODE_TTL_S,
  isAllowedRedirect,
  isLoopback,
  MAX_CLIENTS,
  MAX_GRANTS_PER_ACCOUNT,
  OAUTH_SCOPE,
  redirectMatches,
} from '../domain/auth/oauth.ts';
import {
  registerRequest,
  type AuthorizeCheckResponse,
  type AuthorizeParams,
  type GrantView,
} from '../domain/contract/oauth.ts';
import type { AccountStore, OAuthGrantRecord, OAuthStore } from '../domain/ports.ts';
import type { KeyOwner } from './api-keys.ts';

/** A code between consent and token; it lives only in the memory of the server. */
export interface OAuthCode {
  clientId: string;
  redirectUri: string;
  challenge: string;
  resource: string | undefined;
  accountId: string;
  expiresAt: string;
}

/** Codes by the hash of the code; `take` hands a code out once and forgets it. */
export interface OAuthCodeStore {
  put(codeHash: string, code: OAuthCode): void;
  take(codeHash: string): OAuthCode | undefined;
}

export interface OAuthDeps {
  oauth: OAuthStore;
  accounts: AccountStore;
  codes: OAuthCodeStore;
  /** `SMUTJE_PUBLIC_URL` without `/` at the end. */
  issuer: string;
  /** Current time as an ISO timestamp. */
  now(): string;
  newId(): string;
  /** 32 random bytes as base64url (43 characters). */
  newToken(): string;
  /** SHA-256 of a token as hex; only this is stored. */
  hashToken(token: string): string;
  /** SHA-256 of a text as base64url without padding, for PKCE (RFC 7636). */
  sha256Base64Url(text: string): string;
}

export type OAuthFailure = { ok: false; status: 400 | 401; error: string; description?: string };
export type RegisterResult =
  | {
      ok: true;
      client: {
        client_id: string;
        client_id_issued_at: number;
        client_name: string;
        redirect_uris: string[];
        grant_types: ['authorization_code', 'refresh_token'];
        response_types: ['code'];
        token_endpoint_auth_method: 'none';
      };
    }
  | OAuthFailure;
type CheckFailure = 'unknown-client' | 'bad-redirect' | 'too-many-grants';
/** Like `AuthorizeCheckResponse` without `off`, which only the route knows. */
export type CheckResult =
  | Extract<AuthorizeCheckResponse, { ok: true }>
  | { ok: false; reason: CheckFailure }
  | { ok: false; reason: 'redirect'; redirect: string };
export type DecideResult = { ok: true; redirect: string } | { ok: false; reason: CheckFailure };

export const CLIENT_NAME_MAX = 60;
export const DEFAULT_CLIENT_NAME = 'KI-Assistent';
const CLIENT_ID_LENGTH = 22;
const HOUR = 3_600_000;
const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const addMs = (iso: string, ms: number): string => new Date(Date.parse(iso) + ms).toISOString();
const fail = (status: 400 | 401, error: string, description?: string): OAuthFailure =>
  description === undefined
    ? { ok: false, status, error }
    : { ok: false, status, error, description };

/** The address of the MCP endpoint, as the user enters it in the assistant. */
export const resourceOf = (issuer: string): string => `${issuer}/api/mcp`;

/** A client registers itself (RFC 7591); old clients without a connection make room first. */
export function registerClient(deps: OAuthDeps, body: unknown): RegisterResult {
  const parsed = registerRequest.safeParse(body);
  if (!parsed.success) return fail(400, 'invalid_client_metadata');
  const request = parsed.data;
  if (!request.redirect_uris.every(isAllowedRedirect)) return fail(400, 'invalid_redirect_uri');
  const now = deps.now();
  deps.oauth.deleteUnusedClients(addMs(now, -CLIENT_UNUSED_HOURS * HOUR));
  if (deps.oauth.countClients() >= MAX_CLIENTS) {
    return fail(400, 'invalid_client_metadata', 'too many clients');
  }
  const name = request.client_name?.trim().slice(0, CLIENT_NAME_MAX) || DEFAULT_CLIENT_NAME;
  const id = CLIENT_PREFIX + deps.newToken().slice(0, CLIENT_ID_LENGTH);
  deps.oauth.createClient({
    id,
    name,
    redirectUris: request.redirect_uris,
    createdAt: now,
    lastUsedAt: null,
  });
  return {
    ok: true,
    client: {
      client_id: id,
      client_id_issued_at: Math.floor(Date.parse(now) / 1000),
      client_name: name,
      redirect_uris: request.redirect_uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
  };
}

/** The redirect back to the client with the given answer, `state` and `iss` (RFC 9207); a query of the redirect stays. */
function redirectWith(
  deps: OAuthDeps,
  params: AuthorizeParams,
  answer: Record<string, string>,
): string {
  const url = new URL(params.redirect_uri);
  for (const [name, value] of Object.entries(answer)) url.searchParams.append(name, value);
  if (params.state !== undefined) url.searchParams.append('state', params.state);
  url.searchParams.append('iss', deps.issuer);
  return url.toString();
}

/** Empty, or only `assistant:read` (perhaps several times). */
function scopeAllowed(scope: string | undefined): boolean {
  if (scope === undefined) return true;
  return scope.split(' ').every((part) => part === '' || part === OAUTH_SCOPE);
}

/** The error code the client gets back, or undefined if the request is fine. */
function requestError(deps: OAuthDeps, params: AuthorizeParams): string | undefined {
  if (params.response_type !== 'code') return 'unsupported_response_type';
  if (params.code_challenge_method !== 'S256' || !CHALLENGE_PATTERN.test(params.code_challenge)) {
    return 'invalid_request';
  }
  if (!scopeAllowed(params.scope)) return 'invalid_scope';
  if (params.resource !== undefined && params.resource !== resourceOf(deps.issuer)) {
    return 'invalid_target';
  }
  return undefined;
}

/** Checks a request for consent; an unknown client or redirect never leads back to it. */
export function checkAuthorize(
  deps: OAuthDeps,
  accountId: string,
  params: AuthorizeParams,
): CheckResult {
  const client = deps.oauth.findClient(params.client_id);
  if (client === undefined) return { ok: false, reason: 'unknown-client' };
  if (!redirectMatches(client.redirectUris, params.redirect_uri)) {
    return { ok: false, reason: 'bad-redirect' };
  }
  const error = requestError(deps, params);
  if (error !== undefined) {
    return { ok: false, reason: 'redirect', redirect: redirectWith(deps, params, { error }) };
  }
  if (deps.oauth.countGrants(accountId) >= MAX_GRANTS_PER_ACCOUNT) {
    return { ok: false, reason: 'too-many-grants' };
  }
  return {
    ok: true,
    clientName: client.name,
    redirectHost: new URL(params.redirect_uri).host,
    loopback: isLoopback(params.redirect_uri),
    login: deps.accounts.findById(accountId)?.login ?? '',
  };
}

/** The answer of the user: a code on allow, `access_denied` otherwise; both go back to the client. */
export function decideAuthorize(
  deps: OAuthDeps,
  accountId: string,
  params: AuthorizeParams,
  allow: boolean,
): DecideResult {
  const check = checkAuthorize(deps, accountId, params);
  if (!check.ok) {
    if (check.reason === 'redirect') return { ok: true, redirect: check.redirect };
    // Saying no still works with too many connections.
    if (check.reason !== 'too-many-grants' || allow) return { ok: false, reason: check.reason };
  }
  if (!allow) {
    return { ok: true, redirect: redirectWith(deps, params, { error: 'access_denied' }) };
  }
  const code = deps.newToken();
  deps.codes.put(deps.hashToken(code), {
    clientId: params.client_id,
    redirectUri: params.redirect_uri,
    challenge: params.code_challenge,
    resource: params.resource,
    accountId,
    expiresAt: addMs(deps.now(), CODE_TTL_S * 1000),
  });
  return { ok: true, redirect: redirectWith(deps, params, { code }) };
}

function toView(record: OAuthGrantRecord, login?: string): GrantView {
  const view: GrantView = {
    id: record.id,
    clientName: record.clientName,
    createdAt: record.createdAt,
    lastUsedAt: record.lastUsedAt,
  };
  return login === undefined ? view : { ...view, login };
}

/** The own connections; an admin sees those of every account, each with its login. */
export function listGrants(deps: OAuthDeps, owner: KeyOwner): GrantView[] {
  if (owner.role !== 'admin') return deps.oauth.listGrants(owner.accountId).map((g) => toView(g));
  const logins = new Map(deps.accounts.listAccounts().map((a) => [a.id, a.login]));
  return deps.oauth.listGrants(null).map((g) => toView(g, logins.get(g.accountId) ?? ''));
}

/** Deletes an own connection, or any for an admin; a foreign one is `not-found`. */
export function revokeGrant(
  deps: OAuthDeps,
  owner: KeyOwner,
  id: string,
): { ok: true } | { ok: false; reason: 'not-found' } {
  const allowed =
    owner.role === 'admin' || deps.oauth.listGrants(owner.accountId).some((g) => g.id === id);
  if (!allowed || !deps.oauth.deleteGrant(id)) return { ok: false, reason: 'not-found' };
  return { ok: true };
}

/** Deletes connections with an ended refresh token and clients without a connection older than a day. */
export function pruneOAuth(
  deps: Pick<OAuthDeps, 'oauth'>,
  nowIso: string,
): { grants: number; clients: number } {
  const grants = deps.oauth.deleteExpiredGrants(nowIso);
  const clients = deps.oauth.deleteUnusedClients(addMs(nowIso, -CLIENT_UNUSED_HOURS * HOUR));
  return { grants, clients };
}

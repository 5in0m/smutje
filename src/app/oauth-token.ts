// Use cases of the token endpoint and the access token: code with PKCE to tokens, refresh with rotation and theft detection, resolve an access token like a key (ADR-052, ADR-032).
import { API_KEY_ATTEMPT_LOGIN, keyLockSeconds, type ResolvedApiKey } from './api-keys.ts';
import { KEY_TOUCH_MS } from '../domain/auth/api-keys.ts';
import {
  ACCESS_PREFIX,
  ACCESS_TTL_S,
  isPkceVerifier,
  OAUTH_SCOPE,
  OAUTH_TEMPLATE,
  REFRESH_PREFIX,
  REFRESH_TTL_DAYS,
} from '../domain/auth/oauth.ts';
import type { OAuthTokens } from '../domain/ports.ts';
import { resourceOf, type OAuthDeps, type OAuthFailure } from './oauth.ts';

export interface TokenAnswer {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}
export type TokenResult = { ok: true; token: TokenAnswer } | OAuthFailure;
export type ResolvedAccessToken = ResolvedApiKey | { ok: false; reason: 'expired' };

const DAY_MS = 86_400_000;
const addMs = (iso: string, ms: number): string => new Date(Date.parse(iso) + ms).toISOString();
const invalid = (error: string, status: 400 | 401 = 400): OAuthFailure => ({
  ok: false,
  status,
  error,
});
const hintOf = (access: string): string => `${access.slice(0, ACCESS_PREFIX.length + 4)}…`;

/** New tokens: the secrets for the answer and their hashes for the store. */
function issue(
  deps: OAuthDeps,
  now: string,
  previousRefreshHash: string | null,
): { access: string; token: TokenAnswer; stored: OAuthTokens } {
  const access = ACCESS_PREFIX + deps.newToken();
  const refresh = REFRESH_PREFIX + deps.newToken();
  return {
    access,
    token: {
      access_token: access,
      token_type: 'Bearer',
      expires_in: ACCESS_TTL_S,
      refresh_token: refresh,
      scope: OAUTH_SCOPE,
    },
    stored: {
      accessHash: deps.hashToken(access),
      accessExpiresAt: addMs(now, ACCESS_TTL_S * 1000),
      refreshHash: deps.hashToken(refresh),
      refreshExpiresAt: addMs(now, REFRESH_TTL_DAYS * DAY_MS),
      previousRefreshHash,
    },
  };
}

/** A `resource` that is there must be the address of the MCP endpoint (RFC 8707). */
const wrongResource = (deps: OAuthDeps, form: Readonly<Record<string, string>>): boolean =>
  form['resource'] !== undefined && form['resource'] !== resourceOf(deps.issuer);

/** `grant_type=authorization_code`: a code once, for its client and redirect, with the matching verifier. */
export function exchangeCode(deps: OAuthDeps, form: Readonly<Record<string, string>>): TokenResult {
  const { code, redirect_uri: redirectUri, client_id: clientId, code_verifier: verifier } = form;
  if (code === undefined || redirectUri === undefined || clientId === undefined) {
    return invalid('invalid_request');
  }
  if (verifier === undefined) return invalid('invalid_request');
  const client = deps.oauth.findClient(clientId);
  if (client === undefined) return invalid('invalid_client', 401);
  if (wrongResource(deps, form)) return invalid('invalid_target');
  const now = deps.now();
  const stored = deps.codes.take(deps.hashToken(code));
  if (stored === undefined) {
    // Only unknown codes count against the shared lock (ADR-052).
    deps.accounts.recordFailedLogin(API_KEY_ATTEMPT_LOGIN, now);
    return invalid('invalid_grant');
  }
  const account = deps.accounts.findById(stored.accountId);
  if (
    Date.parse(stored.expiresAt) <= Date.parse(now) ||
    stored.clientId !== clientId ||
    stored.redirectUri !== redirectUri ||
    !isPkceVerifier(verifier) ||
    deps.sha256Base64Url(verifier) !== stored.challenge ||
    account === undefined
  ) {
    return invalid('invalid_grant');
  }
  const issued = issue(deps, now, null);
  deps.oauth.createGrant({
    id: deps.newId(),
    accountId: account.id,
    clientId,
    clientName: client.name,
    hint: hintOf(issued.access),
    ...issued.stored,
    createdAt: now,
    lastUsedAt: null,
  });
  deps.oauth.touchClient(clientId, now);
  return { ok: true, token: issued.token };
}

/** `grant_type=refresh_token`: new tokens, the old refresh token is spent; spending it twice ends the connection (OAuth 2.1). */
export function refreshToken(deps: OAuthDeps, form: Readonly<Record<string, string>>): TokenResult {
  const { refresh_token: refresh, client_id: clientId } = form;
  if (refresh === undefined || clientId === undefined) return invalid('invalid_request');
  if (deps.oauth.findClient(clientId) === undefined) return invalid('invalid_client', 401);
  if (wrongResource(deps, form)) return invalid('invalid_target');
  const now = deps.now();
  const hash = deps.hashToken(refresh);
  const stolen = deps.oauth.findGrantByPreviousRefresh(hash);
  if (stolen !== undefined) {
    deps.oauth.deleteGrant(stolen.id);
    return invalid('invalid_grant');
  }
  const grant = deps.oauth.findGrantByRefresh(hash);
  if (grant === undefined) {
    deps.accounts.recordFailedLogin(API_KEY_ATTEMPT_LOGIN, now);
    return invalid('invalid_grant');
  }
  if (Date.parse(grant.refreshExpiresAt) <= Date.parse(now) || grant.clientId !== clientId) {
    return invalid('invalid_grant');
  }
  const issued = issue(deps, now, hash);
  deps.oauth.replaceTokens(grant.id, issued.stored);
  return { ok: true, token: issued.token };
}

/** The account behind an access token, with the rights of `assistant-read`; same lock as the keys, an ended but known token is no failed attempt. */
export function resolveAccessToken(
  deps: OAuthDeps,
  token: string,
  nowIso: string,
): ResolvedAccessToken {
  const retryAfterSeconds = keyLockSeconds(deps.accounts, nowIso);
  if (retryAfterSeconds !== undefined) return { ok: false, reason: 'locked', retryAfterSeconds };
  const grant = deps.oauth.findGrantByAccess(deps.hashToken(token));
  const account = grant && deps.accounts.findById(grant.accountId);
  if (grant === undefined || account === undefined) {
    deps.accounts.recordFailedLogin(API_KEY_ATTEMPT_LOGIN, nowIso);
    return { ok: false, reason: 'unknown' };
  }
  if (Date.parse(grant.accessExpiresAt) <= Date.parse(nowIso)) {
    return { ok: false, reason: 'expired' };
  }
  if (
    grant.lastUsedAt === null ||
    Date.parse(nowIso) - Date.parse(grant.lastUsedAt) >= KEY_TOUCH_MS
  ) {
    deps.oauth.touchGrant(grant.id, nowIso);
  }
  return {
    ok: true,
    accountId: account.id,
    personId: account.personId,
    role: account.role,
    template: OAUTH_TEMPLATE,
    keyId: grant.id,
    keyName: grant.clientName,
    hint: grant.hint,
  };
}

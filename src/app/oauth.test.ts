// Tests OAuth for MCP from registration to refresh: PKCE after RFC 7636, codes once, rotation with theft detection, lock only for unknown tokens, limits and pruning (ADR-052); fixed clock, counted tokens, in-memory database.
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AuthorizeParams } from '../domain/contract/oauth.ts';
import type { Account } from '../domain/ports.ts';
import { createAccountStore } from '../storage/sqlite/account-store.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { createOAuthStore } from '../storage/sqlite/oauth-store.ts';
import {
  checkAuthorize,
  decideAuthorize,
  listGrants,
  pruneOAuth,
  registerClient,
  revokeGrant,
  type OAuthCode,
  type OAuthDeps,
} from './oauth.ts';
import { exchangeCode, refreshToken, resolveAccessToken } from './oauth-token.ts';

const T0 = '2026-11-25T10:00:00.000Z';
const ISSUER = 'https://smutje.example';
const RESOURCE = `${ISSUER}/api/mcp`;
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
// RFC 7636, appendix B.
const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

const account = (n: number, role: Account['role']): Account => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  login: `crew${String(n)}`,
  personId: `00000000-0000-4000-8000-00000000001${String(n)}`,
  passwordHash: 'fake',
  role,
  createdAt: T0,
});
const admin = account(1, 'admin');
const member = account(2, 'member');

let db: DatabaseSync;
let deps: OAuthDeps;
let clock: number;
const at = (s: number): void => {
  clock = Date.parse(T0) + s * 1000;
};
const failedAttempts = (): number =>
  deps.accounts.countFailedLogins(null, '2000-01-01T00:00:00.000Z');

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  const accounts = createAccountStore(db);
  accounts.createAccount(admin);
  accounts.createAccount(member);
  const codes = new Map<string, OAuthCode>();
  let counter = 0;
  clock = Date.parse(T0);
  deps = {
    oauth: createOAuthStore(db),
    accounts,
    codes: {
      put: (hash, code) => codes.set(hash, code),
      take(hash) {
        const code = codes.get(hash);
        codes.delete(hash);
        return code;
      },
    },
    issuer: ISSUER,
    now: () => new Date(clock).toISOString(),
    newId: () => {
      counter += 1;
      return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
    },
    newToken: () => {
      counter += 1;
      return `${String(counter).padStart(4, '0')}${'t'.repeat(39)}`;
    },
    hashToken: (token) => createHash('sha256').update(token).digest('hex'),
    sha256Base64Url: (text) => createHash('sha256').update(text).digest('base64url'),
  };
});

function register(redirects = [CALLBACK, 'http://localhost/callback']): string {
  const result = registerClient(deps, { redirect_uris: redirects, client_name: 'Claude' });
  if (!result.ok) throw new Error(result.error);
  return result.client.client_id;
}

const params = (clientId: string, extra: Partial<AuthorizeParams> = {}): AuthorizeParams => ({
  client_id: clientId,
  redirect_uri: CALLBACK,
  response_type: 'code',
  code_challenge: CHALLENGE,
  code_challenge_method: 'S256',
  state: 'zustand-1',
  scope: 'assistant:read',
  resource: RESOURCE,
  ...extra,
});

/** Allows and returns the code from the redirect. */
function allow(
  clientId: string,
  accountId = member.id,
  extra: Partial<AuthorizeParams> = {},
): string {
  const decided = decideAuthorize(deps, accountId, params(clientId, extra), true);
  if (!decided.ok) throw new Error(decided.reason);
  const code = new URL(decided.redirect).searchParams.get('code');
  if (code === null) throw new Error(decided.redirect);
  return code;
}

const codeForm = (clientId: string, code: string, extra: Record<string, string> = {}) => ({
  grant_type: 'authorization_code',
  code,
  redirect_uri: CALLBACK,
  client_id: clientId,
  code_verifier: VERIFIER,
  resource: RESOURCE,
  ...extra,
});

function connect(clientId: string, accountId = member.id): { access: string; refresh: string } {
  const result = exchangeCode(deps, codeForm(clientId, allow(clientId, accountId)));
  if (!result.ok) throw new Error(result.error);
  return { access: result.token.access_token, refresh: result.token.refresh_token };
}

describe('the whole flow', () => {
  it('registers, checks, allows, exchanges, resolves and refreshes', () => {
    const registered = registerClient(deps, {
      redirect_uris: [CALLBACK],
      client_name: 'Claude',
      token_endpoint_auth_method: 'none',
      unbekanntes_feld: 1,
    });
    expect(registered).toMatchObject({
      ok: true,
      client: {
        client_name: 'Claude',
        redirect_uris: [CALLBACK],
        client_id_issued_at: Date.parse(T0) / 1000,
        token_endpoint_auth_method: 'none',
      },
    });
    if (!registered.ok) return;
    const clientId = registered.client.client_id;
    expect(clientId).toMatch(/^smc_[A-Za-z0-9_-]{22}$/);

    expect(checkAuthorize(deps, member.id, params(clientId))).toEqual({
      ok: true,
      clientName: 'Claude',
      redirectHost: 'claude.ai',
      loopback: false,
      login: 'crew2',
    });
    const decided = decideAuthorize(deps, member.id, params(clientId), true);
    if (!decided.ok) throw new Error(decided.reason);
    const back = new URL(decided.redirect);
    expect(back.origin + back.pathname).toBe(CALLBACK);
    expect(back.searchParams.get('state')).toBe('zustand-1');
    expect(back.searchParams.get('iss')).toBe(ISSUER);
    const code = back.searchParams.get('code') ?? '';

    const exchanged = exchangeCode(deps, codeForm(clientId, code));
    if (!exchanged.ok) throw new Error(exchanged.error);
    expect(exchanged.token).toMatchObject({
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'assistant:read',
    });
    expect(exchanged.token.access_token).toMatch(/^smo_[A-Za-z0-9_-]{43}$/);
    expect(exchanged.token.refresh_token).toMatch(/^smr_[A-Za-z0-9_-]{43}$/);

    const resolved = resolveAccessToken(deps, exchanged.token.access_token, deps.now());
    expect(resolved).toMatchObject({
      ok: true,
      accountId: member.id,
      template: 'assistant-read',
      keyName: 'Claude',
      hint: `${exchanged.token.access_token.slice(0, 8)}…`,
    });

    at(1800);
    const refreshed = refreshToken(deps, {
      grant_type: 'refresh_token',
      refresh_token: exchanged.token.refresh_token,
      client_id: clientId,
    });
    if (!refreshed.ok) throw new Error(refreshed.error);
    expect(refreshed.token.refresh_token).not.toBe(exchanged.token.refresh_token);
    expect(resolveAccessToken(deps, exchanged.token.access_token, deps.now())).toMatchObject({
      ok: false,
      reason: 'unknown',
    });
    expect(resolveAccessToken(deps, refreshed.token.access_token, deps.now()).ok).toBe(true);

    // The spent refresh token once more: theft, the connection ends.
    expect(
      refreshToken(deps, {
        grant_type: 'refresh_token',
        refresh_token: exchanged.token.refresh_token,
        client_id: clientId,
      }),
    ).toMatchObject({ ok: false, error: 'invalid_grant' });
    expect(listGrants(deps, { accountId: member.id, role: 'member' })).toEqual([]);
    expect(
      refreshToken(deps, {
        grant_type: 'refresh_token',
        refresh_token: refreshed.token.refresh_token,
        client_id: clientId,
      }),
    ).toMatchObject({ ok: false, error: 'invalid_grant' });
  });

  it('takes the loopback redirect of Claude Code with any port', () => {
    const clientId = register();
    const redirect = 'http://localhost:51234/callback';
    expect(
      checkAuthorize(deps, member.id, params(clientId, { redirect_uri: redirect })),
    ).toMatchObject({
      ok: true,
      redirectHost: 'localhost:51234',
      loopback: true,
    });
    const code = allow(clientId, member.id, { redirect_uri: redirect });
    expect(exchangeCode(deps, codeForm(clientId, code, { redirect_uri: redirect })).ok).toBe(true);
  });

  it('denies with access_denied and keeps a query of the redirect', () => {
    const clientId = register(['https://a.example/cb?x=1']);
    const decided = decideAuthorize(
      deps,
      member.id,
      params(clientId, { redirect_uri: 'https://a.example/cb?x=1', state: undefined }),
      false,
    );
    expect(decided).toEqual({
      ok: true,
      redirect: `https://a.example/cb?x=1&error=access_denied&iss=${encodeURIComponent(ISSUER)}`,
    });
  });
});

describe('the code', () => {
  it.each([
    ['a wrong verifier', { code_verifier: 'x'.repeat(43) }],
    ['a short verifier', { code_verifier: 'x' }],
    ['another redirect', { redirect_uri: 'http://localhost/callback' }],
  ])('refuses %s with invalid_grant', (_, extra) => {
    const clientId = register();
    const code = allow(clientId);
    expect(exchangeCode(deps, codeForm(clientId, code, extra))).toMatchObject({
      ok: false,
      status: 400,
      error: 'invalid_grant',
    });
  });

  it('is good only once and only for 60 seconds', () => {
    const clientId = register();
    const code = allow(clientId);
    expect(exchangeCode(deps, codeForm(clientId, code)).ok).toBe(true);
    expect(exchangeCode(deps, codeForm(clientId, code))).toMatchObject({ error: 'invalid_grant' });
    const late = allow(clientId);
    at(61);
    expect(exchangeCode(deps, codeForm(clientId, late))).toMatchObject({ error: 'invalid_grant' });
  });

  it('belongs to its client', () => {
    const clientId = register();
    const other = register();
    const code = allow(clientId);
    expect(exchangeCode(deps, codeForm(other, code))).toMatchObject({ error: 'invalid_grant' });
  });

  it('answers invalid_client for an unknown client and invalid_target for a wrong resource', () => {
    const clientId = register();
    const code = allow(clientId);
    expect(exchangeCode(deps, codeForm('smc_unbekannt', code))).toMatchObject({
      status: 401,
      error: 'invalid_client',
    });
    expect(
      exchangeCode(deps, codeForm(clientId, code, { resource: 'https://anders.example/api/mcp' })),
    ).toMatchObject({ error: 'invalid_target' });
  });
});

describe('checking the request', () => {
  it('never leads back for an unknown client or redirect', () => {
    const clientId = register();
    expect(checkAuthorize(deps, member.id, params('smc_unbekannt'))).toEqual({
      ok: false,
      reason: 'unknown-client',
    });
    expect(
      checkAuthorize(
        deps,
        member.id,
        params(clientId, { redirect_uri: 'https://boese.example/cb' }),
      ),
    ).toEqual({ ok: false, reason: 'bad-redirect' });
  });

  it.each([
    ['response_type', { response_type: 'token' }, 'unsupported_response_type'],
    ['plain PKCE', { code_challenge_method: 'plain' }, 'invalid_request'],
    ['a short challenge', { code_challenge: 'abc' }, 'invalid_request'],
    ['another scope', { scope: 'proposals:write' }, 'invalid_scope'],
    ['another resource', { resource: 'https://anders.example/api/mcp' }, 'invalid_target'],
  ])('leads back with an error for %s', (_, extra, error) => {
    const clientId = register();
    const check = checkAuthorize(deps, member.id, params(clientId, extra));
    expect(check).toMatchObject({ ok: false, reason: 'redirect' });
    if (check.ok || check.reason !== 'redirect') return;
    const back = new URL(check.redirect);
    expect(back.searchParams.get('error')).toBe(error);
    expect(back.searchParams.get('state')).toBe('zustand-1');
    expect(back.searchParams.get('iss')).toBe(ISSUER);
  });

  it('allows an empty scope and no resource', () => {
    const clientId = register();
    const check = checkAuthorize(deps, member.id, {
      ...params(clientId),
      scope: '',
      resource: undefined,
    });
    expect(check.ok).toBe(true);
  });

  it('refuses an eleventh connection, but still lets the user say no', () => {
    const clientId = register();
    for (let i = 0; i < 10; i += 1) connect(clientId);
    expect(checkAuthorize(deps, member.id, params(clientId))).toEqual({
      ok: false,
      reason: 'too-many-grants',
    });
    expect(decideAuthorize(deps, member.id, params(clientId), true)).toEqual({
      ok: false,
      reason: 'too-many-grants',
    });
    expect(decideAuthorize(deps, member.id, params(clientId), false).ok).toBe(true);
  });
});

describe('registration', () => {
  it.each([
    [
      'an http redirect off loopback',
      { redirect_uris: ['http://example.com/cb'] },
      'invalid_redirect_uri',
    ],
    ['no redirect', { redirect_uris: [] }, 'invalid_client_metadata'],
    [
      'a secret method',
      { redirect_uris: [CALLBACK], token_endpoint_auth_method: 'client_secret_basic' },
      'invalid_client_metadata',
    ],
    ['no object', 'kaputt', 'invalid_client_metadata'],
  ])('refuses %s', (_, body, error) => {
    expect(registerClient(deps, body)).toMatchObject({ ok: false, status: 400, error });
  });

  it('cuts the name and falls back to a default', () => {
    const long = registerClient(deps, { redirect_uris: [CALLBACK], client_name: 'x'.repeat(100) });
    expect(long.ok && long.client.client_name).toBe('x'.repeat(60));
    const none = registerClient(deps, { redirect_uris: [CALLBACK] });
    expect(none.ok && none.client.client_name).toBe('KI-Assistent');
  });

  it('takes a 21st client only after an old unused one is pruned', () => {
    for (let i = 0; i < 20; i += 1) register();
    expect(registerClient(deps, { redirect_uris: [CALLBACK] })).toMatchObject({
      ok: false,
      error: 'invalid_client_metadata',
      description: 'too many clients',
    });
    at(24 * 3600 + 1);
    expect(registerClient(deps, { redirect_uris: [CALLBACK] }).ok).toBe(true);
  });

  it('keeps old clients that have a connection', () => {
    const used = register();
    connect(used);
    for (let i = 0; i < 19; i += 1) register();
    at(24 * 3600 + 1);
    for (let i = 0; i < 19; i += 1)
      expect(registerClient(deps, { redirect_uris: [CALLBACK] }).ok).toBe(true);
    expect(registerClient(deps, { redirect_uris: [CALLBACK] }).ok).toBe(false);
    expect(deps.oauth.findClient(used)).toBeDefined();
  });
});

describe('resolving an access token', () => {
  it('says expired after an hour without a failed attempt, unknown with one', () => {
    const clientId = register();
    const { access } = connect(clientId);
    at(3601);
    expect(resolveAccessToken(deps, access, deps.now())).toEqual({ ok: false, reason: 'expired' });
    expect(failedAttempts()).toBe(0);
    expect(resolveAccessToken(deps, `smo_${'u'.repeat(43)}`, deps.now())).toEqual({
      ok: false,
      reason: 'unknown',
    });
    expect(failedAttempts()).toBe(1);
  });

  it('counts an unknown code and an unknown refresh token as failed attempts', () => {
    const clientId = register();
    exchangeCode(deps, codeForm(clientId, 'unbekannt'));
    refreshToken(deps, { refresh_token: `smr_${'u'.repeat(43)}`, client_id: clientId });
    expect(failedAttempts()).toBe(2);
  });

  it('refuses a refresh token after 30 days', () => {
    const clientId = register();
    const { refresh } = connect(clientId);
    at(30 * 86_400 + 1);
    expect(refreshToken(deps, { refresh_token: refresh, client_id: clientId })).toMatchObject({
      error: 'invalid_grant',
    });
    expect(failedAttempts()).toBe(0);
  });
});

describe('connections', () => {
  it('lists own ones, all for an admin, and revokes only own ones', () => {
    const clientId = register();
    connect(clientId, member.id);
    connect(clientId, admin.id);
    const own = listGrants(deps, { accountId: member.id, role: 'member' });
    expect(own).toEqual([
      { id: expect.any(String) as string, clientName: 'Claude', createdAt: T0, lastUsedAt: null },
    ]);
    const all = listGrants(deps, { accountId: admin.id, role: 'admin' });
    expect(all.map((g) => g.login)).toEqual(['crew2', 'crew1']);
    const adminGrant = all[1]?.id ?? '';
    expect(revokeGrant(deps, { accountId: member.id, role: 'member' }, adminGrant)).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(revokeGrant(deps, { accountId: admin.id, role: 'admin' }, own[0]?.id ?? '')).toEqual({
      ok: true,
    });
  });

  it('go with their account', () => {
    const clientId = register();
    const { access } = connect(clientId);
    db.prepare('DELETE FROM accounts WHERE id = ?').run(member.id);
    expect(listGrants(deps, { accountId: admin.id, role: 'admin' })).toEqual([]);
    expect(resolveAccessToken(deps, access, deps.now())).toMatchObject({ reason: 'unknown' });
  });

  it('are pruned with an ended refresh token, unused clients after a day', () => {
    const clientId = register();
    register();
    connect(clientId);
    at(30 * 86_400 + 1);
    expect(pruneOAuth(deps, deps.now())).toEqual({ grants: 1, clients: 2 });
    expect(pruneOAuth(deps, deps.now())).toEqual({ grants: 0, clients: 0 });
  });
});

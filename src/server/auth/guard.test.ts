// Tests the Origin check of the guard (ADR-004), the sign-in with an API key or an OAuth access token: only the header counts, rights from the template, and the challenge on MCP (ADR-032, ADR-052).
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApiKey, resolveApiKey } from '../../app/api-keys.ts';
import type { Account } from '../../domain/ports.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppData, type AppData } from '../data.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';
import { guardRoutes, mcpChallenge, originAllowed } from './guard.ts';
import { createPasswordHasher } from './password.ts';
import { SESSION_COOKIE } from './session-cookie.ts';

it.each([
  ['http://127.0.0.1:8080', '127.0.0.1:8080', undefined, true],
  ['http://localhost:5173', 'localhost:5173', undefined, true],
  ['http://127.0.0.1:8081', '127.0.0.1:8080', undefined, false],
  ['https://boese.example', '127.0.0.1:8080', undefined, false],
  ['https://smutje.example.org', '127.0.0.1:8080', 'https://smutje.example.org', true],
  ['https://smutje.example.org', '127.0.0.1:8080', 'https://smutje.example.org/', true],
  ['null', '127.0.0.1:8080', undefined, false],
  ['file:///etc', '127.0.0.1:8080', undefined, false],
  ['http://127.0.0.1:8080', undefined, undefined, false],
])('origin %j, host %j, public url %j → %j', (origin, host, publicUrl, allowed) => {
  expect(originAllowed(origin, host, publicUrl)).toBe(allowed);
});

describe('sign-in with an API key', () => {
  const T0 = '2026-11-19T10:00:00.000Z';
  const COOKIE_TOKEN = 'erfundenes-sitzungs-token';
  const account: Account = {
    id: '00000000-0000-4000-8000-000000000001',
    login: 'crew',
    personId: '00000000-0000-4000-8000-000000000002',
    passwordHash: 'fake',
    role: 'admin',
    createdAt: T0,
  };
  let data: AppData;
  let secret = '';
  let keyId = '';
  let byPattern: Map<string, Route>;

  /** Echoes the session the handler got. */
  const echo = (request: ApiRequest): ApiResponse => ({
    status: 200,
    body: { session: request.session },
  });

  beforeAll(() => {
    const db = openDatabase(':memory:');
    migrate(db, migrations);
    const key = new Uint8Array(32).fill(5);
    checkDataKey(db, createDataCipher(key));
    data = createAppData(db, key, createPasswordHasher(1024));
    data.accounts.createAccount(account);
    data.accounts.createSession({
      tokenHash: createHash('sha256').update(COOKIE_TOKEN).digest('hex'),
      accountId: account.id,
      createdAt: T0,
      lastSeenAt: '2099-01-01T00:00:00.000Z',
      expiresAt: '2099-01-31T00:00:00.000Z',
    });
    const created = createApiKey(data.apiKeys, account.id, {
      name: 'Kurzbefehl',
      template: 'shortcut-import',
    });
    if (!created.ok) throw new Error('no key');
    secret = created.secret;
    keyId = created.key.id;
    const guarded = guardRoutes(
      [
        { method: 'GET', pattern: '/api/ohne-recht', handler: echo },
        { method: 'POST', pattern: '/api/import-test', handler: echo, scope: 'recipes:import' },
        {
          method: 'GET',
          pattern: '/api/setzt-cookie',
          handler: () => ({ status: 200, headers: { 'Set-Cookie': 'x=1' } }),
          scope: 'recipes:import',
        },
      ],
      {
        auth: data.auth,
        publicUrl: undefined,
        resolveKey: (token) => resolveApiKey(data.apiKeys, token, T0),
      },
    );
    byPattern = new Map(guarded.map((route) => [route.pattern, route]));
  });

  function call(pattern: string, headers: Record<string, string>): Promise<ApiResponse> {
    const route = byPattern.get(pattern);
    if (route === undefined) throw new Error(pattern);
    return Promise.resolve(
      route.handler({
        method: route.method,
        path: pattern,
        params: {},
        query: new URLSearchParams(),
        headers,
        body: undefined,
      }),
    );
  }

  const bearer = (token: string): Record<string, string> => ({ authorization: `Bearer ${token}` });
  const cookie = { cookie: `${SESSION_COOKIE}=${COOKIE_TOKEN}` };

  it('refuses a key on a route without scope', async () => {
    expect(await call('/api/ohne-recht', bearer(secret))).toEqual({
      status: 403,
      body: { error: 'forbidden' },
    });
  });

  it('lets a key with the right template through, marked as key', async () => {
    const answer = await call('/api/import-test', bearer(secret));
    expect(answer).toEqual({
      status: 200,
      body: {
        session: {
          accountId: account.id,
          personId: account.personId,
          role: 'admin',
          via: 'key',
          key: {
            id: keyId,
            name: 'Kurzbefehl',
            hint: secret.slice(0, 8) + '…',
            template: 'shortcut-import',
          },
        },
      },
    });
  });

  it.each([
    ['no Bearer', { authorization: secret }],
    ['Basic', { authorization: `Basic ${secret}` }],
    ['an empty header', { authorization: '' }],
    ['a token that is no key', bearer('smk_kurz')],
    ['two tokens', { authorization: `Bearer ${secret} ${secret}` }],
  ])('answers 401 for %s', async (_, headers) => {
    expect(await call('/api/import-test', headers)).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    });
  });

  it('ignores a valid cookie when the header is there', async () => {
    const unknown = bearer(`smk_${'u'.repeat(43)}`);
    expect(await call('/api/ohne-recht', { ...cookie, ...unknown })).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    });
    expect(await call('/api/ohne-recht', { ...cookie, authorization: 'kaputt' })).toMatchObject({
      status: 401,
    });
  });

  it('signs in with the cookie as before, marked as cookie', async () => {
    expect(await call('/api/ohne-recht', cookie)).toMatchObject({
      status: 200,
      body: { session: { accountId: account.id, via: 'cookie' } },
    });
  });

  it('answers 429 with Retry-After while keys are locked', async () => {
    const [locked] = guardRoutes(
      [{ method: 'GET', pattern: '/api/x', handler: echo, scope: 'recipes:import' }],
      {
        auth: data.auth,
        publicUrl: undefined,
        resolveKey: () => ({ ok: false, reason: 'locked', retryAfterSeconds: 42 }),
      },
    );
    const answer = await locked?.handler({
      method: 'GET',
      path: '/api/x',
      params: {},
      query: new URLSearchParams(),
      headers: bearer(secret),
      body: undefined,
    });
    expect(answer).toEqual({
      status: 429,
      body: { error: 'too-many-attempts', retryAfterSeconds: 42 },
      headers: { 'Retry-After': '42' },
    });
  });

  it('never sends a cookie to a key', async () => {
    const answer = await call('/api/setzt-cookie', bearer(secret));
    expect(answer.status).toBe(200);
    expect(answer.headers?.['Set-Cookie']).toBeUndefined();
  });
});

describe('sign-in with an OAuth access token', () => {
  const ACCESS = `smo_${'a'.repeat(43)}`;
  const ENDED = `smo_${'e'.repeat(43)}`;
  const COOKIE_TOKEN = 'erfundenes-oauth-sitzungs-token';
  const account: Account = {
    id: '00000000-0000-4000-8000-000000000011',
    login: 'crew',
    personId: '00000000-0000-4000-8000-000000000012',
    passwordHash: 'fake',
    role: 'member',
    createdAt: '2026-11-25T10:00:00.000Z',
  };
  const echo = (request: ApiRequest): ApiResponse => ({
    status: 200,
    body: { session: request.session },
  });
  let byPattern: Map<string, Route>;

  beforeAll(() => {
    const db = openDatabase(':memory:');
    migrate(db, migrations);
    const key = new Uint8Array(32).fill(6);
    checkDataKey(db, createDataCipher(key));
    const data = createAppData(db, key, createPasswordHasher(1024));
    data.accounts.createAccount(account);
    data.accounts.createSession({
      tokenHash: createHash('sha256').update(COOKIE_TOKEN).digest('hex'),
      accountId: account.id,
      createdAt: account.createdAt,
      lastSeenAt: '2099-01-01T00:00:00.000Z',
      expiresAt: '2099-01-31T00:00:00.000Z',
    });
    const guarded = guardRoutes(
      [
        { method: 'POST', pattern: '/api/mcp', handler: echo, scope: 'assistant:connect' },
        { method: 'POST', pattern: '/api/vorschlag', handler: echo, scope: 'proposals:write' },
        { method: 'POST', pattern: '/api/oauth/authorize', handler: echo },
      ],
      {
        auth: data.auth,
        publicUrl: 'https://smutje.example/',
        resolveKey: () => ({ ok: false, reason: 'unknown' }),
        resolveAccessToken: (token) =>
          token === ACCESS
            ? {
                ok: true,
                accountId: account.id,
                personId: account.personId,
                role: 'member',
                template: 'assistant-read',
                keyId: 'verbindung-1',
                keyName: 'Claude',
                hint: 'smo_aaaa…',
              }
            : token === ENDED
              ? { ok: false, reason: 'expired' }
              : { ok: false, reason: 'unknown' },
      },
    );
    byPattern = new Map(guarded.map((route) => [route.pattern, route]));
  });

  function call(pattern: string, headers: Record<string, string>): Promise<ApiResponse> {
    const route = byPattern.get(pattern);
    if (route === undefined) throw new Error(pattern);
    return Promise.resolve(
      route.handler({
        method: route.method,
        path: pattern,
        params: {},
        query: new URLSearchParams(),
        headers,
        body: undefined,
      }),
    );
  }
  const bearer = (token: string): Record<string, string> => ({ authorization: `Bearer ${token}` });

  it('builds a session like a key with the template assistant-read', async () => {
    expect(await call('/api/mcp', bearer(ACCESS))).toEqual({
      status: 200,
      body: {
        session: {
          accountId: account.id,
          personId: account.personId,
          role: 'member',
          via: 'key',
          key: {
            id: 'verbindung-1',
            name: 'Claude',
            hint: 'smo_aaaa…',
            template: 'assistant-read',
          },
        },
      },
    });
  });

  it('gives the token no more than reading', async () => {
    expect(await call('/api/vorschlag', bearer(ACCESS))).toMatchObject({ status: 403 });
  });

  it('points to the metadata on a 401 of MCP, with invalid_token for an ended token', async () => {
    const challenge = mcpChallenge('https://smutje.example', false);
    expect(challenge).toBe(
      'Bearer resource_metadata="https://smutje.example/.well-known/oauth-protected-resource/api/mcp", scope="assistant:read"',
    );
    expect((await call('/api/mcp', {})).headers).toEqual({ 'WWW-Authenticate': challenge });
    expect((await call('/api/mcp', bearer(`smo_${'u'.repeat(43)}`))).headers).toEqual({
      'WWW-Authenticate': challenge,
    });
    expect((await call('/api/mcp', bearer(ENDED))).headers).toEqual({
      'WWW-Authenticate': mcpChallenge('https://smutje.example', true),
    });
    expect(mcpChallenge('https://smutje.example', true)).toMatch(/^Bearer error="invalid_token", /);
  });

  it('answers 401 to a refresh token in the header, without a challenge off MCP', async () => {
    expect(await call('/api/vorschlag', bearer(`smr_${'a'.repeat(43)}`))).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    });
  });

  it('takes the consent with the cookie, never with a header', async () => {
    const cookie = { cookie: `${SESSION_COOKIE}=${COOKIE_TOKEN}` };
    expect(await call('/api/oauth/authorize', cookie)).toMatchObject({
      status: 200,
      body: { session: { via: 'cookie' } },
    });
    expect(await call('/api/oauth/authorize', { ...cookie, ...bearer(ACCESS) })).toMatchObject({
      status: 403,
    });
  });
});

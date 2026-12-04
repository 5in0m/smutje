// Tests OAuth for MCP over real HTTP: metadata, the challenge on MCP, registration with its limit, consent with a session, token endpoint, reading MCP with an access token, the log, and OAuth off without a public address (ADR-052).
import { createHash } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const PUBLIC = 'https://smutje.example';
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');
const CHALLENGE_HEADER =
  'Bearer resource_metadata="https://smutje.example/.well-known/oauth-protected-resource/api/mcp", scope="assistant:read"';

interface Running {
  server: Server;
  origin: string;
  cookie: string;
  lines: string[];
}

async function start(publicUrl: string | undefined): Promise<Running> {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(9);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  const lines: string[] = [];
  const server = createAppServer({
    routes: createRoutes(data, { setupCode: CODE, publicUrl, log: (line) => lines.push(line) }),
    staticRoot: '.',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const setup = await fetch(`${origin}/api/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      setupCode: CODE,
      login: 'crew',
      name: 'Crew',
      password: 'erfundenes-passwort-1',
    }),
  });
  const cookie = (setup.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  return { server, origin, cookie, lines };
}

async function stop(running: Running): Promise<void> {
  running.server.closeAllConnections();
  await new Promise((resolve) => running.server.close(resolve));
}

describe('with a public address', () => {
  let on: Running;
  beforeAll(async () => {
    on = await start(PUBLIC);
  });
  afterAll(() => stop(on));

  const json = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(on.origin + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const form = (fields: Record<string, string>) =>
    fetch(`${on.origin}/api/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    });
  const mcp = (token: string, method: string, params?: object) =>
    fetch(`${on.origin}/api/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, ...(params ? { params } : {}) }),
    });

  /** Registers, allows with the session and exchanges the code. */
  async function connect(): Promise<{ clientId: string; access: string; refresh: string }> {
    const registered = await json('/api/oauth/register', {
      redirect_uris: [CALLBACK],
      client_name: 'Claude',
    });
    const { client_id: clientId } = (await registered.json()) as { client_id: string };
    const params = {
      client_id: clientId,
      redirect_uri: CALLBACK,
      response_type: 'code',
      code_challenge: CHALLENGE,
      code_challenge_method: 'S256',
      state: 'zustand',
      resource: `${PUBLIC}/api/mcp`,
    };
    const check = await json('/api/oauth/authorize/check', params, { Cookie: on.cookie });
    expect(await check.json()).toMatchObject({ ok: true, clientName: 'Claude', login: 'crew' });
    const decided = await json(
      '/api/oauth/authorize',
      { ...params, allow: true },
      { Cookie: on.cookie },
    );
    const { redirect } = (await decided.json()) as { redirect: string };
    const code = new URL(redirect).searchParams.get('code') ?? '';
    const token = await form({
      grant_type: 'authorization_code',
      code,
      redirect_uri: CALLBACK,
      client_id: clientId,
      code_verifier: VERIFIER,
      resource: `${PUBLIC}/api/mcp`,
    });
    expect(token.status).toBe(200);
    expect(token.headers.get('cache-control')).toBe('no-store');
    const body = (await token.json()) as { access_token: string; refresh_token: string };
    return { clientId, access: body.access_token, refresh: body.refresh_token };
  }

  it('serves both protected resource metadata documents as JSON, not HTML', async () => {
    const expected = {
      resource: 'https://smutje.example/api/mcp',
      authorization_servers: ['https://smutje.example'],
      scopes_supported: ['assistant:read'],
      bearer_methods_supported: ['header'],
      resource_name: 'Smutje',
    };
    for (const path of [
      '/.well-known/oauth-protected-resource/api/mcp',
      '/.well-known/oauth-protected-resource',
    ]) {
      const response = await fetch(on.origin + path);
      expect(response.headers.get('content-type')).toContain('application/json');
      expect(await response.json()).toEqual(expected);
    }
  });

  it('serves the authorization server metadata', async () => {
    const response = await fetch(`${on.origin}/.well-known/oauth-authorization-server`);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toEqual({
      issuer: 'https://smutje.example',
      authorization_endpoint: 'https://smutje.example/oauth/authorize',
      token_endpoint: 'https://smutje.example/api/oauth/token',
      registration_endpoint: 'https://smutje.example/api/oauth/register',
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: ['assistant:read'],
      authorization_response_iss_parameter_supported: true,
    });
  });

  it('answers MCP without sign-in with 401 and the challenge', async () => {
    const response = await fetch(`${on.origin}/api/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe(CHALLENGE_HEADER);
  });

  it('runs the whole flow and reads MCP with the access token, but only reads', async () => {
    const { clientId, access, refresh } = await connect();
    const list = (await (await mcp(access, 'tools/list')).json()) as {
      result: { tools: { name: string }[] };
    };
    const names = list.result.tools.map((tool) => tool.name);
    expect(names).toContain('search_recipes');
    expect(names).toContain('get_recipe');
    expect(names).not.toContain('propose_plan');
    expect(names).not.toContain('add_recipe');
    const call = await mcp(access, 'tools/call', { name: 'propose_plan', arguments: {} });
    expect(await call.json()).toMatchObject({ error: { code: -32602 } });

    const refreshed = await form({
      grant_type: 'refresh_token',
      refresh_token: refresh,
      client_id: clientId,
    });
    expect(refreshed.status).toBe(200);
    const { access_token: next } = (await refreshed.json()) as { access_token: string };
    expect((await mcp(next, 'tools/list')).status).toBe(200);
    const old = await mcp(access, 'tools/list');
    expect(old.status).toBe(401);
    expect(old.headers.get('www-authenticate')).toBe(CHALLENGE_HEADER);

    const grants = (await (
      await fetch(`${on.origin}/api/oauth/grants`, { headers: { Cookie: on.cookie } })
    ).json()) as { grants: { id: string; clientName: string }[] };
    expect(grants.grants.map((g) => g.clientName)).toContain('Claude');
    const id = grants.grants.at(-1)?.id ?? '';
    const revoked = await fetch(`${on.origin}/api/oauth/grants/${id}`, {
      method: 'DELETE',
      headers: { Cookie: on.cookie },
    });
    expect(revoked.status).toBe(204);
    expect((await mcp(next, 'tools/list')).status).toBe(401);

    // The log names actions and outcomes, never tokens, codes, state or names.
    const log = on.lines.filter((line) => line.startsWith('oauth '));
    expect(log).toEqual(
      expect.arrayContaining([
        'oauth register status=ok',
        'oauth authorize status=allow',
        'oauth token status=ok',
        'oauth refresh status=ok',
        'oauth revoke status=ok',
      ]),
    );
    const all = on.lines.join('\n');
    for (const secret of [access, refresh, next, VERIFIER, CHALLENGE, 'zustand', 'Claude']) {
      expect(all).not.toContain(secret);
    }
  });

  it('answers JSON at the token endpoint with 400 invalid_request', async () => {
    const response = await json('/api/oauth/token', { grant_type: 'authorization_code' });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_request' });
  });

  it('answers an unknown grant type and an unknown client', async () => {
    expect(await (await form({ grant_type: 'password' })).json()).toEqual({
      error: 'unsupported_grant_type',
    });
    const unknown = await form({
      grant_type: 'refresh_token',
      refresh_token: 'x',
      client_id: 'smc_unbekannt',
    });
    expect(unknown.status).toBe(401);
    expect(await unknown.json()).toEqual({ error: 'invalid_client' });
  });

  it('takes the consent only with a session, never with a header', async () => {
    const { access } = await connect();
    const withHeader = await json(
      '/api/oauth/authorize',
      {},
      { Cookie: on.cookie, Authorization: `Bearer ${access}` },
    );
    expect(withHeader.status).toBe(403);
    expect((await json('/api/oauth/authorize/check', {})).status).toBe(401);
  });

  it('refuses the eleventh registration in an hour with 429', async () => {
    const fresh = await start(PUBLIC);
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 11; i += 1) {
        const response = await fetch(`${fresh.origin}/api/oauth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ redirect_uris: [CALLBACK] }),
        });
        statuses.push(response.status);
        if (response.status === 429) expect(response.headers.get('retry-after')).not.toBeNull();
      }
      expect(statuses).toEqual([...Array<number>(10).fill(201), 429]);
    } finally {
      await stop(fresh);
    }
  });
});

describe('without a public address', () => {
  let off: Running;
  beforeAll(async () => {
    off = await start(undefined);
  });
  afterAll(() => stop(off));

  it('answers the metadata and the endpoints with 404', async () => {
    for (const path of [
      '/.well-known/oauth-protected-resource/api/mcp',
      '/.well-known/oauth-authorization-server',
    ]) {
      const response = await fetch(off.origin + path);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'not-found' });
    }
    const register = await fetch(`${off.origin}/api/oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uris: [CALLBACK] }),
    });
    expect(register.status).toBe(404);
  });

  it('says off to the consent page and leaves MCP without a challenge', async () => {
    const check = await fetch(`${off.origin}/api/oauth/authorize/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: off.cookie },
      body: '{}',
    });
    expect(await check.json()).toEqual({ ok: false, reason: 'off' });
    const response = await fetch(`${off.origin}/api/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer smo_${'a'.repeat(43)}`,
      },
      body: '{}',
    });
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBeNull();
  });
});

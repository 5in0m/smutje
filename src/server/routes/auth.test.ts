// Tests setup, login, logout and /api/me over real HTTP with cookies, the session guard and the Origin check (ADR-004).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const PASSWORD = 'erfundenes-passwort-1';
let server: Server;
let origin: string;

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(5);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  server = createAppServer({
    routes: createRoutes(data, { setupCode: CODE, publicUrl: undefined }),
    staticRoot: '.',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

function post(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(origin + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

const cookieOf = (response: Response): string =>
  (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

describe('auth over HTTP', () => {
  it('runs setup, me, logout and login with the cookie', async () => {
    expect(await (await fetch(`${origin}/api/setup`)).json()).toEqual({ needed: true });
    expect((await fetch(`${origin}/api/me`)).status).toBe(401);

    const wrong = await post('/api/setup', {
      setupCode: 'TEST-TEST-2345-6788',
      login: 'crew',
      name: 'Crew',
      password: PASSWORD,
    });
    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual({ error: 'setup-code' });

    const invalid = await post('/api/setup', {
      setupCode: CODE,
      login: 'crew',
      name: 'Crew',
      password: 'kurz',
    });
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toMatchObject({
      error: 'invalid',
      findings: [{ path: 'password' }],
    });

    const setup = await post('/api/setup', {
      setupCode: CODE,
      login: 'Crew',
      name: 'Crew',
      password: PASSWORD,
    });
    expect(setup.status).toBe(204);
    const setCookie = setup.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/^smutje_session=[A-Za-z0-9_-]{43}; /);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).not.toContain('Secure');
    const cookie = cookieOf(setup);

    const me = await fetch(`${origin}/api/me`, { headers: { Cookie: cookie } });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({
      account: { login: 'crew', role: 'admin' },
      person: { name: 'Crew' },
    });

    expect(
      (await post('/api/setup', { setupCode: CODE, login: 'b', name: 'B', password: PASSWORD }))
        .status,
    ).toBe(409);
    expect(await (await fetch(`${origin}/api/setup`)).json()).toEqual({ needed: false });

    const logout = await post('/api/logout', {}, { Cookie: cookie });
    expect(logout.status).toBe(204);
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await fetch(`${origin}/api/me`, { headers: { Cookie: cookie } })).status).toBe(401);

    const failed = await post('/api/login', { login: 'crew', password: 'falsch-falsch' });
    expect(failed.status).toBe(401);
    expect(await failed.json()).toEqual({ error: 'login-failed' });

    const login = await post('/api/login', { login: 'crew', password: PASSWORD });
    expect(login.status).toBe(204);
    const again = await fetch(`${origin}/api/me`, { headers: { Cookie: cookieOf(login) } });
    expect(again.status).toBe(200);
  });

  it('answers 429 with the waiting time after five failed logins', async () => {
    for (let i = 0; i < 5; i += 1)
      await post('/api/login', { login: 'gesperrt', password: 'falsch' });
    const blocked = await post('/api/login', { login: 'gesperrt', password: 'falsch' });
    expect(blocked.status).toBe(429);
    const body = (await blocked.json()) as { retryAfterSeconds: number };
    expect(body).toMatchObject({ error: 'too-many' });
    expect(body.retryAfterSeconds).toBeGreaterThan(0);
    expect(body.retryAfterSeconds).toBeLessThanOrEqual(900);
  });

  it('refuses writes from a foreign Origin and accepts the own one', async () => {
    const foreign = await post(
      '/api/login',
      { login: 'crew', password: PASSWORD },
      { Origin: 'https://boese.example' },
    );
    expect(foreign.status).toBe(403);
    expect(await foreign.json()).toEqual({ error: 'bad-origin' });
    const own = await post('/api/login', { login: 'crew', password: PASSWORD }, { Origin: origin });
    expect(own.status).toBe(204);
  });

  it('keeps the health check open and bad JSON out', async () => {
    expect((await fetch(`${origin}/api/health`)).status).toBe(200);
    const text = await fetch(`${origin}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'x',
    });
    expect(text.status).toBe(415);
    expect((await post('/api/login', { login: 'crew' })).status).toBe(400);
  });

  it('marks the cookie Secure behind an https proxy', async () => {
    const login = await post(
      '/api/login',
      { login: 'crew', password: PASSWORD },
      { 'X-Forwarded-Proto': 'https' },
    );
    expect(login.headers.get('set-cookie')).toContain('; Secure');
  });
});

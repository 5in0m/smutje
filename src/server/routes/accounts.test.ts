// Tests accounts and people over real HTTP: only admin with a cookie manages accounts, the one-time password only in its answer, the own password and sessions (ADR-004, ADR-032).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAccountResponse,
  createPersonResponse,
  listAccountsResponse,
  listPeopleResponse,
  personResponse,
} from '../../domain/contract/accounts.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData, type AppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const ADMIN_PASSWORD = 'erfundenes-passwort-1';
let server: Server;
let origin: string;
let data: AppData;
let adminCookie: string;
let memberCookie: string;
let adminKey: string;

const cookieOf = (response: Response): string =>
  (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

function send(
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: unknown,
): Promise<Response> {
  return fetch(origin + path, {
    method,
    headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? null : JSON.stringify(body),
  });
}

async function login(name: string, password: string): Promise<string> {
  const response = await send('POST', '/api/login', {}, { login: name, password });
  expect(response.status).toBe(204);
  return cookieOf(response);
}

async function createAccount(name: string): Promise<{ id: string; password: string }> {
  const response = await send(
    'POST',
    '/api/accounts',
    { cookie: adminCookie },
    { login: name, name },
  );
  expect(response.status).toBe(201);
  const body = createAccountResponse.parse(await response.json());
  return { id: body.account.id, password: body.password };
}

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(5);
  checkDataKey(db, createDataCipher(key));
  data = createAppData(db, key, createPasswordHasher(1024));
  server = createAppServer({
    routes: createRoutes(data, { setupCode: CODE, publicUrl: undefined }),
    staticRoot: '.',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;

  const setup = await send(
    'POST',
    '/api/setup',
    {},
    { setupCode: CODE, login: 'kapitaen', name: 'Kapitän', password: ADMIN_PASSWORD },
  );
  adminCookie = cookieOf(setup);
  const member = await createAccount('matrose');
  memberCookie = await login('matrose', member.password);
  const created = await send(
    'POST',
    '/api/keys',
    { cookie: adminCookie },
    { name: 'iPhone', template: 'shortcut-import' },
  );
  adminKey = ((await created.json()) as { secret: string }).secret;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

const ID = '00000000-0000-4000-8000-000000000001';
const adminCalls: [string, string, unknown?][] = [
  ['GET', '/api/accounts'],
  ['POST', '/api/accounts', { login: 'x', name: 'X' }],
  ['POST', `/api/accounts/${ID}/reset-password`, {}],
  ['PUT', `/api/accounts/${ID}/role`, { role: 'admin' }],
  ['DELETE', `/api/accounts/${ID}`],
];

describe('only admin with a cookie', () => {
  it('answers 403 to a member on every account route', async () => {
    for (const [method, path, body] of adminCalls) {
      const response = await send(method, path, { cookie: memberCookie }, body);
      expect(response.status, `${method} ${path}`).toBe(403);
    }
  });

  it('answers 403 to an API key, even of an admin', async () => {
    for (const [method, path, body] of adminCalls) {
      const response = await send(method, path, { authorization: `Bearer ${adminKey}` }, body);
      expect(response.status, `${method} ${path}`).toBe(403);
    }
  });

  it('answers 401 without a session', async () => {
    expect((await send('GET', '/api/accounts', {})).status).toBe(401);
    expect((await send('GET', '/api/people', {})).status).toBe(401);
  });
});

describe('accounts', () => {
  it('creates an account that signs in with the one-time password, shown only once', async () => {
    const { id, password } = await createAccount('leichtmatrose');
    await login('leichtmatrose', password);
    const list = await send('GET', '/api/accounts', { cookie: adminCookie });
    const text = await list.text();
    expect(text).not.toContain(password);
    const accounts = listAccountsResponse.parse(JSON.parse(text)).accounts;
    expect(accounts.find((a) => a.id === id)).toMatchObject({ role: 'member', isSelf: false });
    expect(accounts.find((a) => a.login === 'kapitaen')?.isSelf).toBe(true);
    const people = await send('GET', '/api/people', { cookie: adminCookie });
    expect(await people.text()).not.toContain(password);
  });

  it('refuses a taken login and a bad one', async () => {
    const taken = await send(
      'POST',
      '/api/accounts',
      { cookie: adminCookie },
      { login: 'matrose', name: 'M' },
    );
    expect(taken.status).toBe(422);
    expect(await taken.json()).toEqual({ error: 'login-taken' });
    const bad = await send(
      'POST',
      '/api/accounts',
      { cookie: adminCookie },
      { login: 'mit leer', name: 'M' },
    );
    expect(bad.status).toBe(422);
  });

  it('keeps the last admin and the own account', async () => {
    const self = data.accounts.findByLogin('kapitaen')?.id ?? '';
    const demote = await send(
      'PUT',
      `/api/accounts/${self}/role`,
      { cookie: adminCookie },
      { role: 'member' },
    );
    expect(demote.status).toBe(422);
    expect(await demote.json()).toEqual({ error: 'last-admin' });
    const remove = await send('DELETE', `/api/accounts/${self}`, { cookie: adminCookie });
    expect(remove.status).toBe(422);
    const reset = await send(
      'POST',
      `/api/accounts/${self}/reset-password`,
      { cookie: adminCookie },
      {},
    );
    expect(await reset.json()).toEqual({ error: 'self' });
  });

  it('resets a password, ends the sessions, and removes an account with its sessions', async () => {
    const { id, password } = await createAccount('schiffsjunge');
    const cookie = await login('schiffsjunge', password);
    const reset = await send(
      'POST',
      `/api/accounts/${id}/reset-password`,
      { cookie: adminCookie },
      {},
    );
    expect(reset.status).toBe(200);
    const { password: next } = (await reset.json()) as { password: string };
    expect((await send('GET', '/api/me', { cookie })).status).toBe(401);
    const again = await login('schiffsjunge', next);
    expect(
      (await send('PUT', `/api/accounts/${id}/role`, { cookie: adminCookie }, { role: 'admin' }))
        .status,
    ).toBe(200);
    expect((await send('DELETE', `/api/accounts/${id}`, { cookie: adminCookie })).status).toBe(204);
    expect((await send('GET', '/api/me', { cookie: again })).status).toBe(401);
    const people = listPeopleResponse.parse(
      await (await send('GET', '/api/people', { cookie: adminCookie })).json(),
    ).people;
    expect(people.find((p) => p.name === 'schiffsjunge')?.accountId).toBeNull();
  });
});

describe('the own account', () => {
  it('changes the password: wrong current 403, then only this session lives', async () => {
    const { password } = await createAccount('bootsmann');
    const first = await login('bootsmann', password);
    const second = await login('bootsmann', password);
    const wrong = await send(
      'PUT',
      '/api/me/password',
      { cookie: first },
      { current: 'falsch-falsch', next: 'neues-passwort-1' },
    );
    expect(wrong.status).toBe(403);
    expect(await wrong.json()).toEqual({ error: 'wrong-password' });
    const short = await send(
      'PUT',
      '/api/me/password',
      { cookie: first },
      { current: password, next: 'kurz' },
    );
    expect(short.status).toBe(422);
    const ok = await send(
      'PUT',
      '/api/me/password',
      { cookie: first },
      { current: password, next: 'neues-passwort-1' },
    );
    expect(ok.status).toBe(204);
    expect((await send('GET', '/api/me', { cookie: first })).status).toBe(200);
    expect((await send('GET', '/api/me', { cookie: second })).status).toBe(401);
    await login('bootsmann', 'neues-passwort-1');
  });

  it('logs out everywhere and clears the cookie', async () => {
    const { password } = await createAccount('koch');
    const first = await login('koch', password);
    const second = await login('koch', password);
    const response = await send('POST', '/api/me/logout-everywhere', { cookie: first }, {});
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await send('GET', '/api/me', { cookie: first })).status).toBe(401);
    expect((await send('GET', '/api/me', { cookie: second })).status).toBe(401);
  });
});

describe('people', () => {
  it('lets a member create, rename, undo and delete a person without account', async () => {
    const created = await send('POST', '/api/people', { cookie: memberCookie }, { name: 'Kind' });
    expect(created.status).toBe(201);
    const { id, version } = createPersonResponse.parse(await created.json());
    const renamed = await send(
      'PUT',
      `/api/people/${id}`,
      { cookie: memberCookie },
      { name: 'Lotte', version },
    );
    expect(renamed.status).toBe(200);
    const { tx } = (await renamed.json()) as { tx: number };
    expect((await send('POST', '/api/undo', { cookie: memberCookie }, { tx })).status).toBe(200);
    const stale = await send('DELETE', `/api/people/${id}?version=1`, { cookie: memberCookie });
    expect(stale.status).toBe(409);
    expect(
      (await send('DELETE', `/api/people/${id}?version=3`, { cookie: memberCookie })).status,
    ).toBe(200);
  });

  it('lets a member read a person and change its preferences (M1)', async () => {
    const created = await send('POST', '/api/people', { cookie: memberCookie }, { name: 'Ida' });
    const { id } = createPersonResponse.parse(await created.json());
    const path = `/api/people/${id}/preferences`;
    const unknown = { version: 1, diet: 'vegan', dislikes: [], intolerances: ['einhorn'] };
    const refused = await send('PUT', path, { cookie: memberCookie }, unknown);
    expect(refused.status).toBe(422);
    const saved = await send(
      'PUT',
      path,
      { cookie: memberCookie },
      { ...unknown, intolerances: [] },
    );
    expect(saved.status).toBe(200);
    const read = personResponse.parse(
      await (await send('GET', `/api/people/${id}`, { cookie: memberCookie })).json(),
    );
    expect(read).toMatchObject({ person: { name: 'Ida', diet: 'vegan' }, version: 2 });
    expect((await send('GET', `/api/people/${id}`, {})).status).toBe(401);
    const bad = await send('PUT', path, { cookie: memberCookie }, { version: 2, diet: 'roh' });
    expect(bad.status).toBe(400);
  });

  it('refuses to delete a person with an account', async () => {
    const people = listPeopleResponse.parse(
      await (await send('GET', '/api/people', { cookie: memberCookie })).json(),
    ).people;
    const withAccount = people.find((p) => p.accountId !== null);
    const response = await send(
      'DELETE',
      `/api/people/${withAccount?.id ?? ''}?version=${String(withAccount?.version ?? 1)}`,
      { cookie: memberCookie },
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'has-account' });
  });
});

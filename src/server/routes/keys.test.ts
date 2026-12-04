// Tests the API keys over real HTTP: the secret only in the answer of creating, keys never manage keys, revoked keys are unknown (ADR-032).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createKeyResponse, listKeysResponse } from '../../domain/contract/keys.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData, type AppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
let server: Server;
let origin: string;
let data: AppData;
let adminCookie: string;
let memberCookie: string;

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
    {
      setupCode: CODE,
      login: 'kapitaen',
      name: 'Kapitän',
      password: 'erfundenes-passwort-1',
    },
  );
  adminCookie = cookieOf(setup);
  const added = await data.auth.addAccount('matrose', 'Matrose', 'test');
  if (!added.ok) throw new Error('no account');
  const login = await send(
    'POST',
    '/api/login',
    {},
    {
      login: 'matrose',
      password: added.password,
    },
  );
  memberCookie = cookieOf(login);
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe('API keys over HTTP', () => {
  it('shows the secret only in the answer of creating', async () => {
    const created = await send(
      'POST',
      '/api/keys',
      { cookie: memberCookie },
      {
        name: 'iPhone',
        template: 'shortcut-import',
      },
    );
    expect(created.status).toBe(201);
    const { key, secret } = createKeyResponse.parse(await created.json());
    expect(secret).toMatch(/^smk_[A-Za-z0-9_-]{43}$/);
    expect(key).toMatchObject({ name: 'iPhone', hint: `${secret.slice(0, 8)}…` });

    for (const cookie of [memberCookie, adminCookie]) {
      const listed = await send('GET', '/api/keys', { cookie });
      expect(listed.status).toBe(200);
      const text = await listed.text();
      expect(text).not.toContain(secret);
      expect(text).not.toContain(secret.slice(8));
      expect(listKeysResponse.parse(JSON.parse(text)).keys.map((k) => k.id)).toContain(key.id);
    }
  });

  it('answers 422 with findings', async () => {
    const bad = await send(
      'POST',
      '/api/keys',
      { cookie: memberCookie },
      {
        name: '',
        template: 'alles',
      },
    );
    expect(bad.status).toBe(422);
    expect(await bad.json()).toMatchObject({
      error: 'invalid',
      findings: [{ path: 'name' }, { path: 'template', code: 'unknown-template' }],
    });
    const malformed = await send('POST', '/api/keys', { cookie: memberCookie }, { name: 1 });
    expect(malformed.status).toBe(422);
  });

  it('needs a session: no cookie 401, a key 403', async () => {
    expect((await send('GET', '/api/keys', {})).status).toBe(401);
    const created = createKeyResponse.parse(
      await (
        await send(
          'POST',
          '/api/keys',
          { cookie: memberCookie },
          {
            name: 'Kurzbefehl',
            template: 'shortcut-import',
          },
        )
      ).json(),
    );
    const withKey = await send('GET', '/api/keys', { authorization: `Bearer ${created.secret}` });
    expect(withKey.status).toBe(403);
    expect(withKey.headers.get('set-cookie')).toBeNull();
  });

  it('revokes a key; afterwards the key is unknown', async () => {
    const { key, secret } = createKeyResponse.parse(
      await (
        await send(
          'POST',
          '/api/keys',
          { cookie: memberCookie },
          {
            name: 'Alt',
            template: 'shortcut-import',
          },
        )
      ).json(),
    );
    const bearer = { authorization: `Bearer ${secret}` };
    expect((await send('DELETE', `/api/keys/${key.id}`, bearer)).status).toBe(403);
    expect((await send('DELETE', `/api/keys/${key.id}`, { cookie: memberCookie })).status).toBe(
      204,
    );
    expect((await send('DELETE', `/api/keys/${key.id}`, { cookie: memberCookie })).status).toBe(
      404,
    );
    expect((await send('GET', '/api/keys', bearer)).status).toBe(401);
  });

  it('hides foreign keys from a member, an admin revokes them', async () => {
    const { key } = createKeyResponse.parse(
      await (
        await send(
          'POST',
          '/api/keys',
          { cookie: adminCookie },
          {
            name: 'Admin',
            template: 'shortcut-import',
          },
        )
      ).json(),
    );
    const mine = listKeysResponse.parse(
      await (await send('GET', '/api/keys', { cookie: memberCookie })).json(),
    );
    expect(mine.keys.map((k) => k.id)).not.toContain(key.id);
    expect(mine.keys.every((k) => k.login === undefined)).toBe(true);
    const all = listKeysResponse.parse(
      await (await send('GET', '/api/keys', { cookie: adminCookie })).json(),
    );
    expect(all.keys.find((k) => k.id === key.id)?.login).toBe('kapitaen');
    expect((await send('DELETE', `/api/keys/${key.id}`, { cookie: memberCookie })).status).toBe(
      404,
    );
    const ownOfMember = mine.keys[0]?.id ?? '';
    expect((await send('DELETE', `/api/keys/${ownOfMember}`, { cookie: adminCookie })).status).toBe(
      204,
    );
    expect((await send('DELETE', `/api/keys/${key.id}`, { cookie: adminCookie })).status).toBe(204);
  });
});

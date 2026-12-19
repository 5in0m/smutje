// Tests the store endpoints over real HTTP with a session: 401, create, read, change, delete, findings, in the shopping snapshot (ADR-014).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFoods } from '../../app/foods.ts';
import { shoppingSnapshotResponse } from '../../domain/contract/shopping.ts';
import { buyHereResponse, storeListResponse } from '../../domain/contract/stores.ts';
import type { Food } from '../../domain/model/schema.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
let server: Server;
let origin: string;
let cookie: string;
const apple: Food = {
  id: 'apfel',
  name: 'Apfel',
  synonyms: [],
  aisle: 'obst',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
};

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(6);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  seedFoods(data.documents, { by: 'system', now: '2026-11-23T10:00:00.000Z', newId: () => '' }, [
    apple,
  ]);
  server = createAppServer({
    routes: createRoutes(data, { setupCode: CODE, publicUrl: undefined }),
    staticRoot: '.',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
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
  cookie = (setup.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

async function call(
  method: string,
  path: string,
  body?: unknown,
  withSession = true,
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = withSession ? { Cookie: cookie } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(origin + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
}

const market = { name: 'Wochenmarkt', aisleOrder: ['gemuese', 'obst'], foodIds: ['apfel'] };
const ID = '00000000-0000-4000-8000-000000000001';

describe('stores over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['GET', '/api/stores'],
      ['POST', '/api/stores', { store: market }],
      ['PUT', `/api/stores/${ID}`, { store: market, version: 1 }],
      ['DELETE', `/api/stores/${ID}?version=1`],
      ['PUT', '/api/stores/buy-here', { target: { kind: 'food', id: 'apfel' }, storeIds: [] }],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('sets where a food is bought (L3) and does not treat buy-here as a store id', async () => {
    const created = await call('POST', '/api/stores', { store: market });
    const { id } = created.body as { id: string };
    expect(await call('PUT', '/api/stores/buy-here', { target: 1 })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    expect(
      await call('PUT', '/api/stores/buy-here', {
        target: { kind: 'food', id: 'apfel' },
        storeIds: [ID.replace('1', '9')],
      }),
    ).toMatchObject({ status: 422 });
    const ok = await call('PUT', '/api/stores/buy-here', {
      target: { kind: 'food', id: 'apfel' },
      storeIds: [],
    });
    expect(ok).toMatchObject({ status: 200, body: { changed: 1 } });
    expect(buyHereResponse.safeParse(ok.body).success).toBe(true);
    await call('DELETE', `/api/stores/${id}?version=2`);
  });

  it('creates, lists, changes and deletes; the shopping snapshot carries the stores', async () => {
    const created = await call('POST', '/api/stores', { store: market });
    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };
    const listed = storeListResponse.parse((await call('GET', '/api/stores')).body);
    expect(listed).toEqual({ stores: [{ store: { ...market, id }, version: 1 }], invalid: 0 });

    const snapshot = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    expect(snapshot.stores).toEqual([{ ...market, id }]);

    expect(
      await call('PUT', `/api/stores/${id}`, {
        store: { ...market, aisleOrder: ['obst'] },
        version: 1,
      }),
    ).toMatchObject({ status: 200, body: { version: 2 } });
    expect(await call('PUT', `/api/stores/${id}`, { store: market, version: 1 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 2 },
    });
    expect(await call('PUT', `/api/stores/${id}`, { store: market })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });

    expect(await call('DELETE', `/api/stores/${id}`)).toEqual({
      status: 400,
      body: { error: 'version' },
    });
    expect(await call('DELETE', `/api/stores/${id}?version=2`)).toMatchObject({ status: 200 });
    expect(await call('DELETE', `/api/stores/${id}?version=2`)).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
  });

  it('answers 422 with findings for an unknown food', async () => {
    expect(
      await call('POST', '/api/stores', { store: { name: 'Bioladen', foodIds: ['gibtsnicht'] } }),
    ).toEqual({
      status: 422,
      body: {
        error: 'invalid',
        findings: [{ level: 'error', path: 'foodIds.0', code: 'unknown-food' }],
      },
    });
  });
});

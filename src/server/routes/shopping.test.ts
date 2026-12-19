// Tests the shopping list endpoints over real HTTP with a session: 401, create matches an existing list, lines, remove an own line (E15), set its amount (E17, E22), events, snapshot with people (ADR-007, ADR-013, ADR-017).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  previewResponse,
  sendEventsResponse,
  shoppingSnapshotResponse,
} from '../../domain/contract/shopping.ts';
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

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(6);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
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

const ID = '00000000-0000-4000-8000-000000000001';
const EVENT = '00000000-0000-4000-8000-000000000e01';
const WEEK = { from: '2099-01-05', to: '2099-01-11' };

describe('shopping list over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['POST', '/api/shopping/preview', WEEK],
      ['POST', '/api/shopping/lists', WEEK],
      ['POST', `/api/shopping/lists/${ID}/refresh`, { version: 1 }],
      ['POST', `/api/shopping/lists/${ID}/lines`, { version: 1, name: 'Hefe' }],
      [
        'POST',
        `/api/shopping/lists/${ID}/lines/product`,
        { version: 1, key: 'k', productId: null },
      ],
      ['POST', `/api/shopping/lists/${ID}/lines/remove`, { version: 1, key: 'k' }],
      [
        'POST',
        `/api/shopping/lists/${ID}/lines/amount`,
        { version: 1, key: 'k', amount: null, unit: null },
      ],
      ['POST', '/api/shopping/events', { events: [] }],
      ['GET', '/api/sync/shopping'],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('previews, creates, adds a line, takes events', async () => {
    const preview = previewResponse.parse((await call('POST', '/api/shopping/preview', WEEK)).body);
    expect(preview).toEqual({ lines: [] });
    const created = await call('POST', '/api/shopping/lists', WEEK);
    expect(created).toMatchObject({ status: 201, body: { version: 1 } });
    const { id } = created.body as { id: string };
    expect(
      await call('POST', `/api/shopping/lists/${id}/lines`, { version: 1, name: 'Frische Hefe' }),
    ).toMatchObject({ status: 200, body: { version: 2 } });
    expect(await call('POST', `/api/shopping/lists/${id}/refresh`, { version: 1 })).toMatchObject({
      status: 409,
      body: { error: 'conflict', actualVersion: 2 },
    });
    expect(
      await call('POST', `/api/shopping/lists/${id}/lines/product`, {
        version: 2,
        key: 'name|frische hefe|-',
        productId: ID,
      }),
    ).toMatchObject({ status: 422, body: { findings: [{ code: 'unknown-product' }] } });

    const event = {
      id: EVENT,
      listId: id,
      key: 'name|frische hefe|-',
      basedOn: null,
      status: 'bought',
      at: '2099-01-05T10:00:00.000Z',
    };
    const sent = sendEventsResponse.parse(
      (await call('POST', '/api/shopping/events', { events: [event] })).body,
    );
    expect(sent.results).toEqual([{ eventId: EVENT, result: 'accepted' }]);
    expect(await call('POST', '/api/shopping/events', { events: [{ ...event, by: ID }] })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    // `toPantry` only goes with `bought`, and only as false (E8, ADR-046).
    const other = '00000000-0000-4000-8000-0000000000ee';
    for (const bad of [
      { ...event, id: other, status: 'not-bought', toPantry: false },
      { ...event, id: other, toPantry: true },
    ]) {
      expect(await call('POST', '/api/shopping/events', { events: [bad] })).toEqual({
        status: 400,
        body: { error: 'bad-request' },
      });
    }

    const changes = (await call('GET', '/api/changes?since=0')).body as { lastSeq: number };
    const snapshot = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    expect(snapshot.seq).toBe(changes.lastSeq);
    expect(snapshot.list?.list.lines.map((line) => line.key)).toEqual(['name|frische hefe|-']);
    expect(snapshot.events.map((e) => e.id)).toEqual([EVENT]);
    expect(snapshot.people.map((p) => p.name)).toEqual(['Crew']);
    expect(snapshot.events[0]?.by).toBe(snapshot.people[0]?.accountId);
    expect(snapshot.frequent).toEqual([
      { key: 'name:frische hefe', name: 'Frische Hefe', count: 1 },
    ]);
    expect(await call('POST', '/api/shopping/lists', WEEK)).toMatchObject({ status: 201 });
  });

  it('adds a line with a chosen product (E6), and still without the new fields', async () => {
    const created = await call('POST', '/api/shopping/lists', {
      from: '2099-02-02',
      to: '2099-02-08',
    });
    const { id, version: v1 } = created.body as { id: string; version: number };
    const at = (n: number): number => v1 + n - 1; // the one list lives on: versions count on from its own
    const product = await call('POST', '/api/products', {
      product: { name: 'Hafermilch 1 l', eans: [], pack: { amount: 1, unit: 'l' } },
      cents: 189,
    });
    const productId = (product.body as { id: string }).id;
    const lines = `/api/shopping/lists/${id}/lines`;
    expect(await call('POST', lines, { version: at(1), name: 'Klopapier' })).toMatchObject({
      status: 200,
    });
    expect(
      await call('POST', lines, { version: at(2), name: 'Milch', productId: ID }),
    ).toMatchObject({
      status: 422,
      body: { findings: [{ path: 'productId', code: 'unknown-product' }] },
    });
    expect(await call('POST', lines, { version: at(2), name: 'Milch', productId })).toMatchObject({
      status: 200,
    });
    expect(await call('POST', lines, { version: at(3), name: 'X', foodId: 'Kein Slug' })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    const snapshot = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    expect(snapshot.list?.list.lines.find((line) => line.name === 'Milch')).toMatchObject({
      productId,
      packs: 1,
      unitPriceCents: 189,
      addedAt: expect.any(String) as string,
    });
  });

  it('adds a line written down without network, once, and 404 for a list that is gone (ADR-043)', async () => {
    const created = await call('POST', '/api/shopping/lists', {
      from: '2099-03-02',
      to: '2099-03-08',
    });
    const { id, version: v1 } = created.body as { id: string; version: number };
    const at = (n: number): number => v1 + n - 1; // the one list lives on: versions count on from its own
    const lines = `/api/shopping/lists/${id}/lines`;
    const body = { name: 'Haferflocken', key: 'name|haferflocken|-' };
    const first = await call('POST', lines, body);
    expect(first).toMatchObject({ status: 200, body: { version: at(2) } });
    const again = await call('POST', lines, body);
    expect(again).toEqual({
      status: 200,
      body: { version: at(2), tx: expect.any(Number) as number },
    });
    expect(await call('POST', lines, { version: at(2), name: 'Haferflocken' })).toMatchObject({
      status: 422,
      body: { findings: [{ path: 'name', code: 'duplicate-line' }] },
    });
    expect(await call('POST', `/api/shopping/lists/${ID}/lines`, body)).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
    const snapshot = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    expect(
      snapshot.list?.list.lines.filter((line) => line.key === 'name|haferflocken|-'),
    ).toHaveLength(1);
  });

  it('removes an own line, keeps a line from the plan (E15)', async () => {
    const recipe = await call('POST', '/api/recipes', {
      recipe: {
        title: 'Erfundener Löschkuchen',
        basis: { kind: 'person' },
        ingredients: [{ name: 'Mehl', amount: 100, unit: 'g' }],
        steps: ['Backen.'],
        tags: [],
        source: { kind: 'editor' },
        reviewNotes: [],
      },
    });
    const recipeId = (recipe.body as { id: string }).id;
    const week = { from: '2099-04-06', to: '2099-04-12' };
    expect(
      (
        await call('POST', '/api/plan', {
          entry: { date: week.from, mealId: 'abend', recipeId, persons: 2 },
        })
      ).status,
    ).toBe(201);
    const created = await call('POST', '/api/shopping/lists', week);
    const { id, version: v1 } = created.body as { id: string; version: number };
    const at = (n: number): number => v1 + n - 1; // the one list lives on: versions count on from its own
    await call('POST', `/api/shopping/lists/${id}/lines`, { version: at(1), name: 'Löschtest' });
    const remove = `/api/shopping/lists/${id}/lines/remove`;
    const own = 'name|löschtest|-';
    const before = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    const planKey = before.list?.list.lines.find((line) => !line.manual)?.key ?? '';
    expect(planKey).not.toBe('');

    expect(await call('POST', remove, { version: at(1), key: own })).toMatchObject({
      status: 409,
      body: { error: 'conflict', actualVersion: at(2) },
    });
    expect(await call('POST', remove, { version: at(2), key: planKey })).toMatchObject({
      status: 422,
      body: { findings: [{ path: 'key', code: 'not-manual' }] },
    });
    expect(
      await call('POST', `/api/shopping/lists/${ID}/lines/remove`, { version: at(2), key: own }),
    ).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
    expect(await call('POST', remove, { version: at(2) })).toMatchObject({ status: 400 });
    expect(await call('POST', remove, { version: at(2), key: own })).toEqual({
      status: 200,
      body: { version: at(3), tx: expect.any(Number) as number },
    });
    const after = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    const keys = after.list?.list.lines.map((line) => line.key) ?? [];
    expect(keys).toContain(planKey);
    expect(keys).not.toContain(own); // other tests share the list, so only this one's lines count
  });

  it('sets and removes the amount of an own line (E17)', async () => {
    const week = { from: '2099-05-04', to: '2099-05-10' };
    const created = await call('POST', '/api/shopping/lists', week);
    const { id, version: v1 } = created.body as { id: string; version: number };
    const at = (n: number): number => v1 + n - 1; // the one list lives on: versions count on from its own
    await call('POST', `/api/shopping/lists/${id}/lines`, { version: at(1), name: 'Mengentest' });
    const amount = `/api/shopping/lists/${id}/lines/amount`;
    const own = 'name|mengentest|-';

    expect(
      await call('POST', amount, { version: at(1), key: own, amount: 1, unit: 'kg' }),
    ).toMatchObject({ status: 409, body: { error: 'conflict', actualVersion: at(2) } });
    expect(
      await call('POST', amount, { version: at(2), key: own, amount: -1, unit: null }),
    ).toMatchObject({ status: 400 });
    expect(
      await call('POST', amount, { version: at(2), key: own, amount: null, unit: 'g' }),
    ).toMatchObject({ status: 422, body: { findings: [{ code: 'unit-without-amount' }] } });
    expect(await call('POST', amount, { version: at(2), key: own, amount: 1, unit: 'kg' })).toEqual(
      {
        status: 200,
        body: { version: at(3), tx: expect.any(Number) as number },
      },
    );
    const after = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    expect(after.list?.list.lines.find((line) => line.name === 'Mengentest')).toMatchObject({
      key: 'name|mengentest|kg',
      amount: 1,
      unit: 'kg',
    });
  });

  it('sets the amount of a plan line and remembers the plan amount (E22)', async () => {
    const recipe = await call('POST', '/api/recipes', {
      recipe: {
        title: 'Erfundener Mengenkuchen',
        basis: { kind: 'person' },
        ingredients: [{ name: 'Mehl', amount: 100, unit: 'g' }],
        steps: ['Backen.'],
        tags: [],
        source: { kind: 'editor' },
        reviewNotes: [],
      },
    });
    const recipeId = (recipe.body as { id: string }).id;
    const week = { from: '2099-06-01', to: '2099-06-07' };
    await call('POST', '/api/plan', {
      entry: { date: week.from, mealId: 'abend', recipeId, persons: 2 },
    });
    const created = await call('POST', '/api/shopping/lists', week);
    const { id, version } = created.body as { id: string; version: number };
    const before = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    const planKey = before.list?.list.lines.find((line) => !line.manual)?.key ?? '';
    expect(planKey).not.toBe('');
    const live = before.list?.version ?? version;
    expect(
      await call('POST', `/api/shopping/lists/${id}/lines/amount`, {
        version: live,
        key: planKey,
        amount: 7,
        unit: 'kg',
      }),
    ).toMatchObject({ status: 200 });
    const after = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    expect(after.list?.list.lines.find((line) => line.key === planKey)).toMatchObject({
      amount: 7,
      unit: 'kg',
      planAmount: expect.any(Object) as object,
    });
  });

  it('matches the one list on a second create and changes its range on refresh (E18, ADR-074)', async () => {
    const snapshot = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    const entry = snapshot.list;
    if (entry === null) throw new Error('no list');
    const { id } = entry.list;
    const again = await call('POST', '/api/shopping/lists', WEEK);
    expect(again).toMatchObject({ status: 201, body: { id, version: entry.version + 1 } });
    const refresh = `/api/shopping/lists/${id}/refresh`;
    const version = entry.version + 1;
    expect(await call('POST', refresh, { version, from: '2099-01-01' })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    expect(
      await call('POST', refresh, { version, from: '2099-01-02', to: '2099-01-08' }),
    ).toMatchObject({ status: 200, body: { version: version + 1 } });
    const after = shoppingSnapshotResponse.parse((await call('GET', '/api/sync/shopping')).body);
    expect(after.list?.list).toMatchObject({ id, from: '2099-01-02', to: '2099-01-08' });
  });
});

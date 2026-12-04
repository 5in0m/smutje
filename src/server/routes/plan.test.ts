// Tests the plan endpoints over real HTTP with a session: 401, range, create, move, delete, the plan snapshot, the proposal for ticked ingredients (ADR-007, ADR-017, ADR-045).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_CHANGES } from '../../app/changes.ts';
import { seedFoods } from '../../app/foods.ts';
import { cookedResponse, cookingPreviewResponse } from '../../domain/contract/cooking.ts';
import { planListResponse, planSnapshotResponse } from '../../domain/contract/plan.ts';
import { suggestResponse } from '../../domain/contract/suggest.ts';
import { changesResponse } from '../../domain/contract/recipes.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';
import { parseIndexes } from './plan.ts';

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
  seedFoods(data.documents, { by: 'system', now: '2026-11-23T10:00:00.000Z', newId: () => '' });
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

/** Follows `/api/changes` page by page until a page is not full; the seeded catalog fills more than one. */
async function lastChangeSeq(): Promise<number> {
  let since = 0;
  for (;;) {
    const page = changesResponse.parse(
      (await call('GET', `/api/changes?since=${String(since)}`)).body,
    );
    if (page.changes.length < MAX_CHANGES) return page.lastSeq;
    since = page.lastSeq;
  }
}

const dinner = { date: '2026-11-17', mealId: 'abend', text: 'Pfannkuchen', persons: 2 };

describe('plan over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['GET', '/api/plan?from=2026-11-16'],
      ['POST', '/api/plan', { entry: dinner }],
      ['PUT', '/api/plan/00000000-0000-4000-8000-000000000001', { entry: dinner, version: 1 }],
      ['DELETE', '/api/plan/00000000-0000-4000-8000-000000000001?version=1'],
      ['GET', '/api/sync/plan'],
      ['GET', '/api/plan/00000000-0000-4000-8000-000000000001/cooking'],
      ['POST', '/api/plan/00000000-0000-4000-8000-000000000001/cooked', { version: 1, takes: [] }],
      ['POST', '/api/plan/00000000-0000-4000-8000-000000000001/uncooked', { version: 1 }],
      [
        'POST',
        '/api/plan/00000000-0000-4000-8000-000000000001/prepared',
        { version: 1, takes: [], portions: 2, locationId: 'kuehlschrank' },
      ],
      ['POST', '/api/plan/00000000-0000-4000-8000-000000000001/unprepared', { version: 1 }],
      ['POST', '/api/plan/suggest', { date: '2026-11-24', mealId: 'abend', mode: 'manual' }],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('creates, lists a range, moves and deletes', async () => {
    const created = await call('POST', '/api/plan', { entry: dinner });
    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };
    const listed = planListResponse.parse(
      (await call('GET', '/api/plan?from=2026-11-16&to=2026-11-22')).body,
    );
    expect(listed.entries).toEqual([
      { entry: { ...dinner, id, cooked: false, time: '18:00', minutes: 60 }, version: 1 },
    ]);
    const later = planListResponse.parse((await call('GET', '/api/plan?from=2026-11-18')).body);
    expect(later.entries).toEqual([]);

    const moved = { ...dinner, date: '2026-11-19', mealId: 'mittag' };
    expect(await call('PUT', `/api/plan/${id}`, { entry: moved, version: 1 })).toMatchObject({
      status: 200,
      body: { version: 2 },
    });
    expect(await call('PUT', `/api/plan/${id}`, { entry: moved, version: 1 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 2 },
    });
    expect(await call('DELETE', `/api/plan/${id}`)).toEqual({
      status: 400,
      body: { error: 'version' },
    });
    expect(await call('DELETE', `/api/plan/${id}?version=2`)).toMatchObject({ status: 200 });
    expect(await call('DELETE', `/api/plan/${id}?version=2`)).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
  });

  it('answers 400 for a missing range or a body of the wrong shape, 422 with findings', async () => {
    expect(await call('GET', '/api/plan')).toEqual({ status: 400, body: { error: 'range' } });
    expect(await call('GET', '/api/plan?from=2026-11-16&to=morgen')).toEqual({
      status: 400,
      body: { error: 'range' },
    });
    expect(await call('POST', '/api/plan', dinner)).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    expect(await call('POST', '/api/plan', { entry: { ...dinner, mealId: 'brunch' } })).toEqual({
      status: 422,
      body: {
        error: 'invalid',
        findings: [{ level: 'error', path: 'mealId', code: 'unknown-meal' }],
      },
    });
  });

  it('gives the plan snapshot the last sequence number', async () => {
    await call('POST', '/api/plan', { entry: { ...dinner, date: '2099-01-01' } });
    const lastSeq = await lastChangeSeq();
    const snapshot = planSnapshotResponse.parse((await call('GET', '/api/sync/plan')).body);
    expect(snapshot.seq).toBe(lastSeq);
    expect(snapshot.entries.map((e) => e.entry.date)).toEqual(['2099-01-01']);
  });

  it('proposes what leaves the pantry and marks cooked once', async () => {
    const created = await call('POST', '/api/plan', { entry: { ...dinner, date: '2099-02-01' } });
    const { id } = created.body as { id: string };
    const preview = cookingPreviewResponse.parse(
      (await call('GET', `/api/plan/${id}/cooking`)).body,
    );
    expect(preview).toEqual({
      version: 1,
      cooked: false,
      persons: 2,
      date: '2099-02-01',
      prepared: false,
      lines: [],
      unmatched: [],
    });
    const cooked = await call('POST', `/api/plan/${id}/cooked`, { version: 1, takes: [] });
    expect(cookedResponse.parse(cooked.body).version).toBe(2);
    expect(await call('POST', `/api/plan/${id}/cooked`, { version: 2, takes: [] })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 2 },
    });
    expect(await call('POST', `/api/plan/${id}/cooked`, { takes: [] })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    expect(
      (await call('GET', '/api/plan/00000000-0000-4000-8000-000000000999/cooking')).status,
    ).toBe(404);
    const uncooked = await call('POST', `/api/plan/${id}/uncooked`, { version: 2 });
    expect(cookedResponse.parse(uncooked.body).version).toBe(3);
    expect(await call('POST', `/api/plan/${id}/uncooked`, { version: 3 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 3 },
    });
  });
});

describe('prepared over HTTP (J4)', () => {
  it('prepares once, refuses an unknown place and a bad body, and takes it back', async () => {
    const recipe = await call('POST', '/api/recipes', {
      recipe: {
        title: 'Linsensuppe',
        basis: { kind: 'person' },
        ingredients: [{ amount: 100, unit: 'g', name: 'Linsen' }],
        steps: ['Kochen.'],
        tags: [],
        source: { kind: 'editor' },
        reviewNotes: [],
      },
    });
    const { id: recipeId } = recipe.body as { id: string };
    const created = await call('POST', '/api/plan', {
      entry: { date: '2099-05-01', mealId: 'abend', recipeId, persons: 2 },
    });
    const { id } = created.body as { id: string };
    const body = { version: 1, takes: [], portions: 2, locationId: 'kuehlschrank' };
    expect(
      await call('POST', `/api/plan/${id}/prepared`, { ...body, locationId: 'nirgends' }),
    ).toEqual({
      status: 422,
      body: {
        error: 'invalid',
        findings: [{ level: 'error', path: 'locationId', code: 'unknown-location' }],
      },
    });
    expect(await call('POST', `/api/plan/${id}/prepared`, { version: 1 })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    const prepared = await call('POST', `/api/plan/${id}/prepared`, body);
    expect(cookedResponse.parse(prepared.body).version).toBe(2);
    expect(await call('POST', `/api/plan/${id}/prepared`, { ...body, version: 2 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 2 },
    });
    const back = await call('POST', `/api/plan/${id}/unprepared`, { version: 2 });
    expect(cookedResponse.parse(back.body).version).toBe(3);
  });
});

describe('parseIndexes', () => {
  it('reads indexes of ingredients', () => {
    expect(parseIndexes(null)).toBeUndefined();
    expect(parseIndexes('')).toEqual(new Set());
    expect(parseIndexes('0,2,2')).toEqual(new Set([0, 2]));
    expect(parseIndexes('199')).toEqual(new Set([199]));
  });

  it('refuses anything else', () => {
    expect(parseIndexes('a')).toBe('bad');
    expect(parseIndexes('200')).toBe('bad');
    expect(parseIndexes('01')).toBe('bad');
    expect(parseIndexes('1,')).toBe('bad');
    expect(parseIndexes(Array.from({ length: 200 }, () => '0').join(','))).toEqual(new Set([0]));
    expect(parseIndexes(Array.from({ length: 201 }, () => '0').join(','))).toBe('bad');
  });
});

describe('proposal for ticked ingredients', () => {
  it('proposes only for the ticked ones and refuses a bad list', async () => {
    const recipe = await call('POST', '/api/recipes', {
      recipe: {
        title: 'Testpfanne',
        basis: { kind: 'person' },
        ingredients: [
          { amount: 100, unit: 'g', name: 'Butter', foodId: 'butter' },
          { amount: 200, unit: 'g', name: 'Spaghetti', foodId: 'nudeln' },
        ],
        steps: ['Braten.'],
        tags: [],
        source: { kind: 'editor' },
        reviewNotes: [],
      },
    });
    const { id: recipeId } = recipe.body as { id: string };
    const created = await call('POST', '/api/plan', {
      entry: { date: '2099-03-01', mealId: 'abend', recipeId, persons: 1 },
    });
    const { id } = created.body as { id: string };
    const all = cookingPreviewResponse.parse((await call('GET', `/api/plan/${id}/cooking`)).body);
    expect(all.lines.map((line) => line.ingredientName)).toEqual(['Butter', 'Spaghetti']);
    const first = cookingPreviewResponse.parse(
      (await call('GET', `/api/plan/${id}/cooking?zutaten=0`)).body,
    );
    expect(first.lines.map((line) => line.ingredientName)).toEqual(['Butter']);
    expect(await call('GET', `/api/plan/${id}/cooking?zutaten=x`)).toEqual({
      status: 400,
      body: { error: 'zutaten' },
    });
  });

  it('suggests recipes for a place, pages and names an unknown meal', async () => {
    const recipe = await call('POST', '/api/recipes', {
      recipe: {
        title: 'Vorschlagssuppe',
        basis: { kind: 'person' },
        ingredients: [{ amount: 100, unit: 'g', name: 'Butter' }],
        steps: ['Kochen.'],
        totalMinutes: 20,
        tags: [],
        source: { kind: 'editor' },
        reviewNotes: [],
      },
    });
    const { id: recipeId } = recipe.body as { id: string };
    const wanted = { date: '2099-03-03', mealId: 'abend', mode: 'manual', limit: 20 };
    const answer = await call('POST', '/api/plan/suggest', wanted);
    expect(answer.status).toBe(200);
    const page = suggestResponse.parse(answer.body);
    expect(page.suggestions.map((s) => s.recipeId)).toContain(recipeId);
    const rest = suggestResponse.parse(
      (await call('POST', '/api/plan/suggest', { ...wanted, offset: page.total })).body,
    );
    expect(rest).toEqual({ suggestions: [], total: page.total });
    expect(await call('POST', '/api/plan/suggest', { ...wanted, mealId: 'nacht' })).toEqual({
      status: 422,
      body: {
        error: 'invalid',
        findings: [{ level: 'error', path: 'mealId', code: 'unknown-meal' }],
      },
    });
    expect((await call('POST', '/api/plan/suggest', { ...wanted, limit: 21 })).status).toBe(400);
  });
});

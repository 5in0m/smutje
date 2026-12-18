// Tests the food endpoints over real HTTP with a session: list, read, change with version checks, reset (ADR-022).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFoods } from '../../app/foods.ts';
import { createAccountResponse } from '../../domain/contract/accounts.ts';
import { fakeAiClient, switchAiOn } from '../../app/import-test-support.ts';
import {
  assignFoodResponse,
  backfillCountsResponse,
  backfillResponse,
  foodDefaultResponse,
  foodExtrasResponse,
  foodNutrientsResponse,
  foodListResponse,
  foodSuggestResponse,
  unassignedResponse,
} from '../../domain/contract/foods.ts';
import { foodCatalog } from '../../domain/foods/catalog.de.ts';
import type { AiClient } from '../../domain/ports.ts';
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
  seedFoods(data.documents, {
    by: 'system',
    now: '2026-11-19T10:00:00.000Z',
    newId: () => 'unused',
  });
  switchAiOn(data.documents);
  const answer = { aisle: 'trockenware', diet: 'vegan', season: [], available: [] };
  const extras = {
    gPerMl: null,
    stueck: 250,
    zehe: null,
    bund: null,
    scheibe: null,
    zweig: null,
    blatt: null,
    stange: null,
    allergens: ['sellerie'],
  };
  const nutrients = {
    kcal: 282,
    protein: 14.1,
    fat: 13,
    satFat: 2.1,
    carbs: 34.9,
    sugar: 10.3,
    fiber: 34.9,
    salt: 0.1,
  };
  const nutrientsClient = fakeAiClient({ recipeAnswer: JSON.stringify(nutrients) }).client;
  const foodClient = fakeAiClient({ recipeAnswer: JSON.stringify(answer) }).client;
  const extrasClient = fakeAiClient({ recipeAnswer: JSON.stringify(extras) }).client;
  const aiClient: AiClient = {
    ...foodClient,
    complete: (request) => {
      if (request.system.includes('estimate the nutrients'))
        return nutrientsClient.complete(request);
      return (
        JSON.stringify(request.parts).includes('Aisle:') ? extrasClient : foodClient
      ).complete(request);
    },
  };
  server = createAppServer({
    routes: createRoutes(data, { setupCode: CODE, publicUrl: undefined, aiClient }),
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

const spargel = foodCatalog.find((food) => food.id === 'spargel');
if (spargel === undefined) throw new Error('catalog has no spargel');

describe('foods over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['GET', '/api/foods'],
      ['GET', '/api/foods/spargel'],
      ['PUT', '/api/foods/spargel', { food: spargel, version: 1 }],
      ['POST', '/api/foods/spargel/reset', { version: 1 }],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('lists all foods in a valid answer', async () => {
    const result = await call('GET', '/api/foods');
    expect(result.status).toBe(200);
    const parsed = foodListResponse.parse(result.body);
    expect(parsed.foods).toHaveLength(foodCatalog.length);
  });

  it('changes with version checks and resets to the default', async () => {
    const changed = { ...spargel, season: [4, 5, 6], available: [3, 4, 5, 6] };
    const put = await call('PUT', '/api/foods/spargel', { food: changed, version: 1 });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({ version: 2 });
    expect(await call('GET', '/api/foods/spargel')).toEqual({
      status: 200,
      body: { food: changed, version: 2 },
    });
    expect(await call('PUT', '/api/foods/spargel', { food: changed, version: 1 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 2 },
    });
    const reset = await call('POST', '/api/foods/spargel/reset', { version: 2 });
    expect(reset.status).toBe(200);
    const after = (await call('GET', '/api/foods/spargel')).body as {
      food: { available: number[] };
    };
    expect(after.food.available).toEqual([4, 5, 6]);
  });

  it('shows the default of a catalog food and 404 for an unknown one', async () => {
    const result = await call('GET', '/api/foods/spargel/default');
    expect(result.status).toBe(200);
    expect(foodDefaultResponse.parse(result.body)).toEqual({ food: spargel });
    expect(await call('GET', '/api/foods/gibt-es-nicht/default')).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
    expect((await call('GET', '/api/foods/spargel/default', undefined, false)).status).toBe(401);
  });

  it('answers 404 for an unknown id and for an id that is no slug', async () => {
    expect((await call('GET', '/api/foods/unbekannt')).status).toBe(404);
    expect((await call('GET', '/api/foods/Spargel!')).status).toBe(404);
  });

  it('answers 400 for a body that does not fit and 422 for a food that is invalid', async () => {
    expect((await call('PUT', '/api/foods/spargel', { food: spargel })).status).toBe(400);
    const bad = await call('PUT', '/api/foods/spargel', {
      food: { ...spargel, season: [3], available: [4] },
      version: 3,
    });
    expect(bad.status).toBe(422);
    expect(JSON.stringify(bad.body)).toContain('"path":"season"');
  });

  it('creates, refuses a second time, forgets a learned text and deletes', async () => {
    const own = {
      ...spargel,
      id: 'ignoriert',
      name: 'Grünkohl-Pesto',
      synonyms: [],
      learned: ['kohl pesto'],
    };
    const created = await call('POST', '/api/foods', { food: own });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: 'gruenkohl-pesto', version: 1 });
    const again = await call('POST', '/api/foods', { food: own });
    expect(again.status).toBe(422);
    expect(JSON.stringify(again.body)).toContain('name-taken');
    expect((await call('POST', '/api/foods', {})).status).toBe(400);

    const missing = await call('POST', '/api/foods/gruenkohl-pesto/forget', {
      text: 'unbekannt',
      version: 1,
    });
    expect(missing.status).toBe(422);
    expect(JSON.stringify(missing.body)).toContain('not-learned');
    const forgot = await call('POST', '/api/foods/gruenkohl-pesto/forget', {
      text: 'Kohl Pesto',
      version: 1,
    });
    expect(forgot).toMatchObject({ status: 200, body: { version: 2 } });

    const deleted = await call('DELETE', '/api/foods/gruenkohl-pesto?version=2');
    expect(deleted.status).toBe(200);
    expect((await call('GET', '/api/foods/gruenkohl-pesto')).status).toBe(404);
  });

  it('refuses to delete a catalog food with 422 catalog-food', async () => {
    const result = await call('DELETE', '/api/foods/apfel?version=1');
    expect(result.status).toBe(422);
    expect(JSON.stringify(result.body)).toContain('catalog-food');
    expect((await call('DELETE', '/api/foods/apfel')).status).toBe(400);
    expect((await call('DELETE', '/api/foods/apfel?version=1', undefined, false)).status).toBe(401);
  });

  it('suggests the details of a new food with the AI', async () => {
    expect(await call('POST', '/api/foods/suggest', { name: 'Buchweizenmehl' }, false)).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    });
    expect(await call('POST', '/api/foods/suggest', { name: 'x'.repeat(61) })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    const response = await call('POST', '/api/foods/suggest', { name: 'Buchweizenmehl' });
    expect(response.status).toBe(200);
    expect(foodSuggestResponse.parse(response.body).suggestion).toEqual({
      aisle: 'trockenware',
      diet: 'vegan',
      season: [],
      available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    });
  });

  it('suggests measures and groups of a food with the AI (F16)', async () => {
    const body = { name: 'Kohlrabi', aisle: 'gemuese' };
    expect((await call('POST', '/api/foods/suggest-extras', body, false)).status).toBe(401);
    expect((await call('POST', '/api/foods/suggest-extras', { name: 'Kohlrabi' })).status).toBe(
      400,
    );
    const response = await call('POST', '/api/foods/suggest-extras', body);
    expect(response.status).toBe(200);
    expect(foodExtrasResponse.parse(response.body).suggestion).toEqual({
      measures: { gPerUnit: { stueck: 250 } },
      allergens: ['sellerie'],
    });
  });

  it('suggests nutrients of a food with the AI (M17)', async () => {
    const body = { name: 'Paprikapulver', aisle: 'gewuerze' };
    expect((await call('POST', '/api/foods/suggest-nutrients', body, false)).status).toBe(401);
    expect(
      (await call('POST', '/api/foods/suggest-nutrients', { name: 'Paprikapulver' })).status,
    ).toBe(400);
    const response = await call('POST', '/api/foods/suggest-nutrients', body);
    expect(response.status).toBe(200);
    expect(foodNutrientsResponse.parse(response.body).suggestion).toEqual({
      kcal: 282,
      protein: 14.1,
      fat: 13,
      satFat: 2.1,
      carbs: 34.9,
      sugar: 10.3,
      fiber: 34.9,
      salt: 0.1,
    });
  });

  it('lists ingredients without food and assigns them in all recipes (F4)', async () => {
    expect((await call('GET', '/api/foods/unassigned', undefined, false)).status).toBe(401);
    const recipe = (title: string) => ({
      recipe: {
        title,
        basis: { kind: 'person' },
        ingredients: [{ name: 'Quellnussöl' }],
        steps: ['Rühren.'],
        tags: [],
        source: { kind: 'editor' },
        reviewNotes: [],
      },
    });
    expect((await call('POST', '/api/recipes', recipe('Salat eins'))).status).toBe(201);
    expect((await call('POST', '/api/recipes', recipe('Salat zwei'))).status).toBe(201);
    const listed = await call('GET', '/api/foods/unassigned');
    expect(listed.status).toBe(200);
    const item = unassignedResponse
      .parse(listed.body)
      .items.find((entry) => entry.text === 'Quellnussöl');
    expect(item?.recipes).toBe(2);
    if (item === undefined) return;

    const stale = item.ids.map((ref) => ({ ...ref, version: ref.version + 1 }));
    const conflict = await call('POST', '/api/foods/assign', {
      text: item.text,
      foodId: 'walnuss',
      recipes: stale,
    });
    expect(conflict.status).toBe(409);
    const unknown = await call('POST', '/api/foods/assign', {
      text: item.text,
      foodId: 'mondstein',
      recipes: item.ids,
    });
    expect(unknown.status).toBe(404);
    expect((await call('POST', '/api/foods/assign', { text: item.text })).status).toBe(400);

    const done = await call('POST', '/api/foods/assign', {
      text: item.text,
      foodId: 'walnuss',
      recipes: item.ids,
    });
    expect(done.status).toBe(200);
    expect(assignFoodResponse.parse(done.body).tx).toBeGreaterThan(0);
    const after = unassignedResponse.parse((await call('GET', '/api/foods/unassigned')).body);
    expect(after.items.some((entry) => entry.text === 'Quellnussöl')).toBe(false);
  });

  it('lets only an admin preview and run "Zuordnung nachholen" and "Alles neu zuordnen"', async () => {
    const created = await call('POST', '/api/accounts', { login: 'matrose', name: 'Matrose' });
    const { password } = createAccountResponse.parse(created.body);
    const login = await fetch(`${origin}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'matrose', password }),
    });
    const member = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    for (const path of ['/api/foods/backfill', '/api/foods/reassign']) {
      for (const [method, body] of [['GET'], ['POST', {}]] as const) {
        expect((await call(method, path, body, false)).status).toBe(401);
        const refused = await fetch(`${origin}${path}`, {
          method,
          headers: { Cookie: member, 'Content-Type': 'application/json' },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        expect(refused.status).toBe(403);
      }
      const preview = await call('GET', path);
      expect(preview.status).toBe(200);
      const counts = backfillCountsResponse.parse(preview.body);
      const run = await call('POST', path, {});
      expect(run.status).toBe(200);
      expect(backfillResponse.parse(run.body)).toMatchObject(counts);
    }
  });
});

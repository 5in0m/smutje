// Tests the rating endpoints over real HTTP with a session: 401, read, set, change, delete, favorite, findings (M2, P9).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFoods } from '../../app/foods.ts';
import { favoritesResponse, recipeRatingsResponse } from '../../domain/contract/ratings.ts';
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

const recipe = {
  title: 'Linsensuppe',
  basis: { kind: 'person' },
  ingredients: [{ amount: 100, unit: 'g', name: 'Linsen' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};
const MISSING = '00000000-0000-4000-8000-000000000001';

describe('ratings over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['GET', '/api/favorites'],
      ['GET', `/api/recipes/${MISSING}/ratings`],
      [
        'PUT',
        `/api/recipes/${MISSING}/ratings/${MISSING}`,
        { stars: 1, minDays: null, version: null },
      ],
      ['POST', `/api/people/${MISSING}/favorites/${MISSING}`, { version: 1 }],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('sets, changes and deletes a rating and toggles a favorite', async () => {
    const { id: recipeId } = (await call('POST', '/api/recipes', { recipe })).body as {
      id: string;
    };
    const { id: personId } = (await call('POST', '/api/people', { name: 'Lotte' })).body as {
      id: string;
    };
    const base = `/api/recipes/${recipeId}/ratings`;
    expect((await call('GET', `/api/recipes/${MISSING}/ratings`)).status).toBe(404);

    const first = await call('PUT', `${base}/${personId}`, {
      stars: 2,
      minDays: 10,
      version: null,
    });
    expect(first).toEqual({ status: 200, body: { version: 1, tx: expect.any(Number) as number } });
    const changed = await call('PUT', `${base}/${personId}`, {
      stars: 3,
      minDays: null,
      version: 1,
    });
    expect(changed.status).toBe(200);
    expect(
      (await call('PUT', `${base}/${personId}`, { stars: 1, minDays: null, version: 1 })).status,
    ).toBe(409);
    expect(
      (await call('PUT', `${base}/${personId}`, { stars: 1, minDays: 400, version: 2 })).status,
    ).toBe(422);
    expect((await call('PUT', `${base}/${personId}`, { stars: 1 })).status).toBe(400);
    expect(
      (await call('PUT', `${base}/${MISSING}`, { stars: 1, minDays: null, version: null })).status,
    ).toBe(422);

    const fav = await call('POST', `/api/people/${personId}/favorites/${recipeId}`, { version: 1 });
    expect(fav).toEqual({
      status: 200,
      body: { version: 2, tx: expect.any(Number) as number, favorite: true },
    });

    const view = recipeRatingsResponse.parse((await call('GET', base)).body);
    expect(view.people.find((p) => p.id === personId)).toEqual({
      id: personId,
      name: 'Lotte',
      favorite: true,
      personVersion: 2,
    });
    expect(view.ratings).toHaveLength(1);
    expect(view.ratings[0]?.rating).toMatchObject({ personId, recipeId, stars: 3 });

    const removed = await call('PUT', `${base}/${personId}`, {
      stars: null,
      minDays: null,
      version: 2,
    });
    expect(removed.status).toBe(200);
    expect(recipeRatingsResponse.parse((await call('GET', base)).body).ratings).toEqual([]);
  });

  it('lists who loves which recipe in the valid format', async () => {
    const { id: recipeId } = (await call('POST', '/api/recipes', { recipe })).body as {
      id: string;
    };
    const { id: personId } = (await call('POST', '/api/people', { name: 'Anna' })).body as {
      id: string;
    };
    await call('POST', `/api/people/${personId}/favorites/${recipeId}`, { version: 1 });
    const answer = await call('GET', '/api/favorites');
    expect(answer.status).toBe(200);
    const parsed = favoritesResponse.parse(answer.body);
    const entry = parsed.recipes.find((r) => r.recipeId === recipeId);
    expect(entry?.people).toEqual([{ id: personId, name: 'Anna', heart: true, threeStars: false }]);
  });
});

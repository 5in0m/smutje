// Tests the recipe, review, undo, changes and settings endpoints over real HTTP with a session, and cooking a recipe not on the plan (ADR-003, ADR-010, ADR-045).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cookNowResponse,
  prepareNowResponse,
  recipeCookingPreviewResponse,
} from '../../domain/contract/cooking.ts';
import { planListResponse } from '../../domain/contract/plan.ts';
import type { RecipeDraft } from '../../domain/model/schema.ts';
import { defaultSettings } from '../../domain/model/settings.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const UNKNOWN = '00000000-0000-4000-8000-000000000999';
let server: Server;
let origin: string;
let cookie: string;

const draft = (title: string, extra: Partial<RecipeDraft> = {}): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Linsen' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  ...extra,
});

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

const cookBody = { date: '2099-04-01', mealId: 'abend', persons: 2, takes: [] };

async function create(title: string, status?: 'review'): Promise<{ id: string; tx: number }> {
  const result = await call('POST', '/api/recipes', { recipe: draft(title), status });
  return result.body as { id: string; tx: number };
}

describe('recipes over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['GET', '/api/recipes'],
      ['GET', `/api/recipes/${UNKNOWN}`],
      ['POST', '/api/recipes', { recipe: draft('X') }],
      ['PUT', `/api/recipes/${UNKNOWN}`, { recipe: draft('X'), version: 1 }],
      ['DELETE', `/api/recipes/${UNKNOWN}?version=1`],
      ['POST', `/api/recipes/${UNKNOWN}/approve`, { version: 1 }],
      ['POST', '/api/review/approve-clean', {}],
      ['POST', '/api/undo', { tx: 1 }],
      ['GET', '/api/changes?since=0'],
      ['GET', '/api/settings'],
      ['GET', `/api/recipes/${UNKNOWN}/cooking?personen=2`],
      ['POST', `/api/recipes/${UNKNOWN}/cooked`, cookBody],
      [
        'POST',
        `/api/recipes/${UNKNOWN}/prepared`,
        { takes: [], portions: 2, locationId: 'kuehlschrank' },
      ],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('creates, reads, lists and updates with version checks', async () => {
    const created = await call('POST', '/api/recipes', { recipe: draft('Erbsensuppe') });
    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };
    expect(created.body).toMatchObject({ version: 1 });

    const read = await call('GET', `/api/recipes/${id}`);
    expect(read).toMatchObject({
      status: 200,
      body: { version: 1, recipe: { id, title: 'Erbsensuppe', status: 'approved' } },
    });
    expect(await call('GET', `/api/recipes/${UNKNOWN}`)).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });

    const list = await call('GET', '/api/recipes');
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ invalid: 0 });
    expect((list.body as { recipes: { id: string }[] }).recipes.map((r) => r.id)).toContain(id);

    const updated = await call('PUT', `/api/recipes/${id}`, {
      recipe: draft('Erbseneintopf'),
      version: 1,
    });
    expect(updated).toMatchObject({ status: 200, body: { version: 2 } });
    expect(await call('PUT', `/api/recipes/${id}`, { recipe: draft('Alt'), version: 1 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 2 },
    });
    expect(
      await call('PUT', `/api/recipes/${UNKNOWN}`, { recipe: draft('X'), version: 1 }),
    ).toEqual({ status: 404, body: { error: 'not-found' } });
  });

  it('answers 422 with findings for an invalid recipe and 400 for a bad request', async () => {
    const invalid = await call('POST', '/api/recipes', { recipe: draft('') });
    expect(invalid).toMatchObject({
      status: 422,
      body: { error: 'invalid', findings: [{ path: 'title' }] },
    });
    expect(await call('POST', '/api/recipes', draft('Ohne Hülle'))).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    expect(
      await call('PUT', `/api/recipes/${UNKNOWN}`, { recipe: draft('X'), version: 0 }),
    ).toEqual({ status: 400, body: { error: 'bad-request' } });
  });

  it('deletes only with a valid version', async () => {
    const { id } = await create('Löschsuppe');
    for (const query of ['', '?version=', '?version=0', '?version=1.5', '?version=abc']) {
      expect(await call('DELETE', `/api/recipes/${id}${query}`)).toEqual({
        status: 400,
        body: { error: 'version' },
      });
    }
    expect(await call('DELETE', `/api/recipes/${id}?version=2`)).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 1 },
    });
    expect(await call('DELETE', `/api/recipes/${id}?version=1`)).toMatchObject({
      status: 200,
      body: { tx: expect.any(Number) as number },
    });
    expect(await call('DELETE', `/api/recipes/${id}?version=1`)).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
  });

  it('approves one recipe and all clean ones', async () => {
    const { id } = await create('Prüfsuppe', 'review');
    expect(await call('POST', `/api/recipes/${id}/approve`, { version: 2 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 1 },
    });
    expect(await call('POST', `/api/recipes/${id}/approve`, { version: 1 })).toMatchObject({
      status: 200,
      body: { version: 2 },
    });
    expect(await call('POST', `/api/recipes/${UNKNOWN}/approve`, { version: 1 })).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });

    await create('Saubere Suppe', 'review');
    const clean = await call('POST', '/api/review/approve-clean', {});
    expect(clean).toMatchObject({ status: 200, body: { count: 1 } });
    expect(await call('POST', '/api/review/approve-clean', {})).toEqual({
      status: 200,
      body: { count: 0, tx: null },
    });
  });

  it('undoes and redoes a command', async () => {
    const { id, tx } = await create('Rückgängigsuppe');
    const undo = await call('POST', '/api/undo', { tx });
    expect(undo.status).toBe(200);
    expect((await call('GET', `/api/recipes/${id}`)).status).toBe(404);
    const redo = await call('POST', '/api/undo', { tx: (undo.body as { tx: number }).tx });
    expect(redo.status).toBe(200);
    expect((await call('GET', `/api/recipes/${id}`)).status).toBe(200);
    expect(await call('POST', '/api/undo', { tx })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 3 },
    });
    expect(await call('POST', '/api/undo', { tx: 999_999 })).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
    expect(await call('POST', '/api/undo', { tx: 'x' })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
  });

  it('lists changes since a number', async () => {
    const all = await call('GET', '/api/changes');
    expect(all.status).toBe(200);
    const { lastSeq } = all.body as { lastSeq: number };
    expect(lastSeq).toBeGreaterThan(0);
    const { id } = await create('Abgleichsuppe');
    const since = await call('GET', `/api/changes?since=${String(lastSeq)}`);
    expect(since).toEqual({
      status: 200,
      body: {
        lastSeq: lastSeq + 1,
        changes: [
          {
            seq: lastSeq + 1,
            tx: lastSeq + 1,
            kind: 'recipe',
            id,
            command: 'recipe.create',
            at: expect.any(String) as string,
            by: expect.any(String) as string,
          },
        ],
      },
    });
    expect(await call('GET', '/api/changes?since=-1')).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
  });

  it('returns the default settings', async () => {
    expect(await call('GET', '/api/settings')).toEqual({
      status: 200,
      body: { settings: defaultSettings },
    });
  });
});

describe('cooking a recipe that is not on the plan', () => {
  it('proposes only with persons and checks the query', async () => {
    const { id } = await create('Linsenpfanne');
    expect(await call('GET', `/api/recipes/${id}/cooking`)).toEqual({
      status: 400,
      body: { error: 'personen' },
    });
    expect(await call('GET', `/api/recipes/${id}/cooking?personen=101`)).toEqual({
      status: 400,
      body: { error: 'personen' },
    });
    expect(await call('GET', `/api/recipes/${id}/cooking?personen=2&vielfaches=30`)).toEqual({
      status: 400,
      body: { error: 'vielfaches' },
    });
    expect(await call('GET', `/api/recipes/${id}/cooking?personen=2&zutaten=x`)).toEqual({
      status: 400,
      body: { error: 'zutaten' },
    });
    const preview = await call('GET', `/api/recipes/${id}/cooking?personen=2&vielfaches=1.5`);
    expect(preview.status).toBe(200);
    expect(recipeCookingPreviewResponse.parse(preview.body)).toEqual({
      lines: [],
      unmatched: ['Linsen'],
    });
    expect((await call('GET', `/api/recipes/${UNKNOWN}/cooking?personen=2`)).status).toBe(404);
  });

  it('prepares the dish without a plan entry (J4)', async () => {
    const { id } = await create('Linsensuppe');
    const body = { takes: [], portions: 2, locationId: 'kuehlschrank' };
    const made = await call('POST', `/api/recipes/${id}/prepared`, body);
    expect(made.status).toBe(201);
    expect(prepareNowResponse.parse(made.body).tx).toBeGreaterThan(0);
    expect(
      (await call('POST', `/api/recipes/${id}/prepared`, { ...body, locationId: 'x' })).status,
    ).toBe(422);
    expect((await call('POST', `/api/recipes/${id}/prepared`, { portions: 0 })).status).toBe(400);
    expect((await call('POST', `/api/recipes/${UNKNOWN}/prepared`, body)).status).toBe(404);
  });

  it('books it cooked with a new plan entry', async () => {
    const { id } = await create('Linsensalat');
    const cooked = await call('POST', `/api/recipes/${id}/cooked`, cookBody);
    expect(cooked.status).toBe(201);
    const { id: entryId } = cookNowResponse.parse(cooked.body);
    const plan = planListResponse.parse((await call('GET', '/api/plan?from=2099-04-01')).body);
    expect(plan.entries).toEqual([
      {
        entry: {
          id: entryId,
          date: '2099-04-01',
          mealId: 'abend',
          recipeId: id,
          persons: 2,
          cooked: true,
          origin: 'manual',
          cookLog: { takes: [] },
        },
        version: 1,
      },
    ]);
    expect(await call('POST', `/api/recipes/${id}/cooked`, { ...cookBody, persons: 0 })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
  });
});

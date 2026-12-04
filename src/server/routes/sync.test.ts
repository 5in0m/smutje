// Tests the snapshot endpoint over real HTTP with a session (ADR-017).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pantrySnapshotResponse } from '../../domain/contract/pantry.ts';
import { recipeSnapshotResponse } from '../../domain/contract/sync.ts';
import type { RecipeDraft } from '../../domain/model/schema.ts';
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

describe('sync over HTTP', () => {
  it('answers 401 without a session', async () => {
    expect(await call('GET', '/api/sync/recipes', undefined, false)).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    });
  });

  it('answers the snapshot of two recipes', async () => {
    for (const title of ['Linsensuppe', 'Apfelmus']) {
      await call('POST', '/api/recipes', { recipe: draft(title) });
    }
    const answer = await call('GET', '/api/sync/recipes');
    expect(answer.status).toBe(200);
    const parsed = recipeSnapshotResponse.parse(answer.body);
    expect(parsed.recipes).toHaveLength(2);
  });

  it('answers 401 for the pantry without a session and the pantry snapshot with a session', async () => {
    expect(await call('GET', '/api/sync/pantry', undefined, false)).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    });
    await call('POST', '/api/pantry', {
      item: { name: 'Reis', locationId: 'vorratsschrank', staple: true },
    });
    const answer = await call('GET', '/api/sync/pantry');
    expect(answer.status).toBe(200);
    expect(pantrySnapshotResponse.parse(answer.body).items).toHaveLength(1);
  });
});

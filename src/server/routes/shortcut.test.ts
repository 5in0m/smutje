// Tests the endpoint of the shortcut over real HTTP: a key of template shortcut-import saves as its account, no key or a revoked one is refused, the key opens nothing else (ADR-032).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFoods } from '../../app/foods.ts';
import { fakeAiClient, fakePages, pageFixture } from '../../app/import-test-support.ts';
import { readAllRecipes } from '../../app/recipes.ts';
import { createKeyResponse } from '../../domain/contract/keys.ts';
import { shortcutRecipeResponse } from '../../domain/contract/shortcut.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData, type AppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const LINK = 'https://rezepte.example/linsensuppe';
let server: Server;
let origin: string;
let cookie: string;
let data: AppData;

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(9);
  checkDataKey(db, createDataCipher(key));
  data = createAppData(db, key, createPasswordHasher(1024));
  seedFoods(data.documents, { by: 'system', now: '2026-11-22T10:00:00.000Z', newId: () => 'x' });
  server = createAppServer({
    routes: createRoutes(data, {
      setupCode: CODE,
      publicUrl: undefined,
      aiClient: fakeAiClient().client,
      pages: fakePages({ [LINK]: pageFixture('einfach.html') }).fetcher,
    }),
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

async function newKey(): Promise<{ id: string; secret: string }> {
  const response = await fetch(`${origin}/api/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ name: 'iPhone', template: 'shortcut-import' }),
  });
  const created = createKeyResponse.parse(await response.json());
  return { id: created.key.id, secret: created.secret };
}

function share(body: unknown, headers: Record<string, string>) {
  return fetch(`${origin}/api/shortcut/recipe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

const bearer = (secret: string) => ({ Authorization: `Bearer ${secret}` });

describe('POST /api/shortcut/recipe', () => {
  it('saves a link with a key, as the account of the key', async () => {
    const { secret } = await newKey();
    const response = await share({ url: LINK }, bearer(secret));
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toBeNull();
    const answer = shortcutRecipeResponse.parse(await response.json());
    expect(answer).toMatchObject({ status: 'saved', title: 'Erfundene Linsensuppe' });
    const account = data.accounts.findByLogin('crew');
    const change = data.documents
      .changesSince(Math.max(0, data.documents.lastSeq() - 1000), 1000)
      .find((entry) => entry.id === answer.recipeId);
    expect(change?.by).toBe(account?.id);
    expect(
      readAllRecipes(data.documents).recipes.find((entry) => entry.recipe.id === answer.recipeId)
        ?.recipe.status,
    ).toBe('review');
  });

  it('answers 200 with the message when nothing is saved, 400 when the request is bad', async () => {
    const { secret } = await newKey();
    const failed = await share({ url: 'kein link' }, bearer(secret));
    expect(failed.status).toBe(200);
    expect(shortcutRecipeResponse.parse(await failed.json())).toMatchObject({
      status: 'failed',
      message: 'Nicht gespeichert. Der Link ist ungültig.',
    });
    const bad = await share({ url: LINK, text: 'Suppe' }, bearer(secret));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'bad-request' });
  });

  it('works with a session too', async () => {
    const response = await share({ text: 'Omas Kuchen' }, { Cookie: cookie });
    expect(response.status).toBe(200);
    expect(shortcutRecipeResponse.parse(await response.json()).status).toBe('saved');
  });

  it('refuses a request without key and session', async () => {
    const response = await share({ text: 'Omas Kuchen' }, {});
    expect(response.status).toBe(401);
  });

  it('refuses a revoked key', async () => {
    const { id, secret } = await newKey();
    const revoked = await fetch(`${origin}/api/keys/${id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    expect(revoked.status).toBe(204);
    expect((await share({ text: 'Omas Kuchen' }, bearer(secret))).status).toBe(401);
  });

  it('opens no other route for the key', async () => {
    const { secret } = await newKey();
    const response = await fetch(`${origin}/api/recipes`, { headers: bearer(secret) });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'forbidden' });
  });
});

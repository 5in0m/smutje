// Tests the import endpoints over real HTTP with an invented AI client and page fetcher: preview → commit → same again, file upload, refusals (ADR-031).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFoods } from '../../app/foods.ts';
import { fakeAiClient, fakePages, pageFixture } from '../../app/import-test-support.ts';
import { commitResponse, previewResponse } from '../../domain/contract/import.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const LINK = 'https://rezepte.example/linsensuppe';
let server: Server;
let origin: string;
let cookie: string;

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(8);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  seedFoods(data.documents, { by: 'system', now: '2026-11-21T10:00:00.000Z', newId: () => 'x' });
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

function post(path: string, body: unknown, type = 'application/json', withCookie = true) {
  return fetch(origin + path, {
    method: 'POST',
    headers: { 'Content-Type': type, ...(withCookie ? { Cookie: cookie } : {}) },
    body: body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body),
  });
}

describe('import endpoints', () => {
  it('previews a link, saves it with a correction and knows it the second time', async () => {
    const first = previewResponse.parse(
      await (await post('/api/import/preview', { kind: 'link', url: LINK })).json(),
    );
    const item = first.preview.items[0];
    expect(item?.status).toBe('new');
    expect(item?.draft.title).toBe('Erfundene Linsensuppe');

    const saved = await post('/api/import/commit', {
      items: [{ draft: item?.draft, action: 'create' }],
      corrections: [{ text: 'Salz', foodId: 'pfeffer' }],
    });
    expect(saved.status).toBe(200);
    expect(commitResponse.parse(await saved.json())).toMatchObject({ created: 1, skipped: 0 });

    const again = previewResponse.parse(
      await (await post('/api/import/preview', { kind: 'link', url: LINK })).json(),
    );
    expect(again.preview.items[0]?.status).toBe('same');
    expect(again.preview.items[0]?.matches.at(-1)).toMatchObject({
      name: 'Salz',
      foodId: 'pfeffer',
      via: 'learned',
    });
  });

  it('reads a file sent as bytes and refuses other content types', async () => {
    const recipe = {
      title: 'Erfundener Eintopf',
      basis: { kind: 'person' },
      ingredients: [],
      steps: [],
      tags: [],
      source: { kind: 'editor', key: 'eintopf-http' },
      reviewNotes: [],
    };
    const file = new TextEncoder().encode(
      JSON.stringify({ format: 'smutje.recipes', version: 1, recipes: [recipe] }),
    );
    const response = await post(
      '/api/import/file?name=export.json',
      file,
      'application/octet-stream',
    );
    expect(previewResponse.parse(await response.json()).preview.items).toHaveLength(1);
    expect((await post('/api/import/file?name=export.json', {})).status).toBe(415);
    expect((await post('/api/import/file', file, 'application/octet-stream')).status).toBe(400);
  });

  it('refuses requests without a session, bad bodies and a broken commit', async () => {
    const anonymous = await post(
      '/api/import/preview',
      { kind: 'text', text: 'x' },
      'application/json',
      false,
    );
    expect(anonymous.status).toBe(401);
    expect((await post('/api/import/photos', { images: [] })).status).toBe(400);
    const broken = await post('/api/import/commit', {
      items: [{ draft: { title: '' }, action: 'create' }],
      corrections: [],
    });
    expect(broken.status).toBe(422);
    expect(await broken.json()).toMatchObject({ error: 'invalid' });
  });
});

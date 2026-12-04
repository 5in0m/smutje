// Tests the photo endpoints over real HTTP with a session: 401, upload without EXIF, show as JPEG never cached, too large, „Was ist das?“ with an invented AI, delete (ADR-038).
import { Buffer } from 'node:buffer';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeAiClient } from '../../app/import-test-support.ts';
import { createPhotoResponse, photoSuggestResponse } from '../../domain/contract/photos.ts';
import { sizedJpeg } from '../../importers/image/test-images.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const JPEG = Buffer.from(sizedJpeg(320, 240)).toString('base64');
let server: Server;
let origin: string;
let cookie: string;

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(7);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  const aiClient = fakeAiClient({ recipeAnswer: JSON.stringify({ items: [] }) }).client;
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

function call(method: string, path: string, body?: unknown, withSession = true) {
  const headers: Record<string, string> = withSession ? { Cookie: cookie } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(origin + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe('photos over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    for (const [method, path, body] of [
      ['POST', '/api/photos', { base64: JPEG }],
      ['GET', `/api/photos/${id}`],
      ['DELETE', `/api/photos/${id}`],
      ['POST', `/api/photos/${id}/suggest`, {}],
    ] as const) {
      expect((await call(method, path, body, false)).status).toBe(401);
    }
  });

  it('stores a photo, shows it as JPEG without EXIF, suggests, deletes', async () => {
    const created = await call('POST', '/api/photos', { base64: JPEG });
    expect(created.status).toBe(201);
    const { id } = createPhotoResponse.parse(await created.json());

    const shown = await call('GET', `/api/photos/${id}`);
    expect(shown.headers.get('content-type')).toBe('image/jpeg');
    expect(shown.headers.get('cache-control')).toBe('no-store');
    const bytes = Buffer.from(await shown.arrayBuffer());
    expect(bytes.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(bytes.includes('Exif')).toBe(false);

    const suggested = await call('POST', `/api/photos/${id}/suggest`, {});
    expect(suggested.status).toBe(200);
    // no key is set: the AI refuses, the answer still fits the format
    expect(photoSuggestResponse.parse(await suggested.json()).ai.failed).toBe('no-key');

    expect((await call('DELETE', `/api/photos/${id}`)).status).toBe(200);
    expect((await call('GET', `/api/photos/${id}`)).status).toBe(404);
  });

  it('refuses a GIF with 422 and a body over 2 MB with 413', async () => {
    const gif = Buffer.from('GIF89a').toString('base64');
    const refused = await call('POST', '/api/photos', { base64: gif });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ findings: [{ code: 'bad-image' }] });
    expect((await call('POST', '/api/photos', { base64: 'A'.repeat(2_100_000) })).status).toBe(413);
  });
});

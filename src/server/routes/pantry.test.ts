// Tests the pantry endpoints over real HTTP with a session: 401, create, read, change, delete, seq of the snapshot (ADR-011).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  pantryListResponse,
  pantryResetResponse,
  pantrySnapshotResponse,
  pantryTextPreviewResponse,
} from '../../domain/contract/pantry.ts';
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
let memberCookie: string;
let keySecret: string;
const logged: string[] = [];

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(6);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  server = createAppServer({
    routes: createRoutes(data, {
      setupCode: CODE,
      publicUrl: undefined,
      log: (line) => logged.push(line),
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
  const asAdmin = { Cookie: cookie, 'Content-Type': 'application/json' };
  const created = await fetch(`${origin}/api/accounts`, {
    method: 'POST',
    headers: asAdmin,
    body: JSON.stringify({ login: 'matrose', name: 'Matrose' }),
  });
  const { password } = (await created.json()) as { password: string };
  const login = await fetch(`${origin}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'matrose', password }),
  });
  memberCookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  const keyResponse = await fetch(`${origin}/api/keys`, {
    method: 'POST',
    headers: asAdmin,
    body: JSON.stringify({ name: 'iPhone', template: 'shortcut-import' }),
  });
  keySecret = ((await keyResponse.json()) as { secret: string }).secret;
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

const rice = { name: 'Reis', locationId: 'vorratsschrank', staple: true };

describe('pantry over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['GET', '/api/pantry'],
      ['POST', '/api/pantry', { item: rice }],
      ['PUT', '/api/pantry/00000000-0000-4000-8000-000000000001', { item: rice, version: 1 }],
      ['DELETE', '/api/pantry/00000000-0000-4000-8000-000000000001?version=1'],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('creates, reads, changes and deletes', async () => {
    const created = await call('POST', '/api/pantry', { item: rice });
    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };
    const listed = pantryListResponse.parse((await call('GET', '/api/pantry')).body);
    expect(listed.items).toEqual([{ item: { ...rice, id }, version: 1 }]);

    const changed = { ...rice, bestBefore: '2027-01-01' };
    expect(await call('PUT', `/api/pantry/${id}`, { item: changed, version: 1 })).toMatchObject({
      status: 200,
      body: { version: 2 },
    });
    expect(await call('PUT', `/api/pantry/${id}`, { item: changed, version: 1 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 2 },
    });
    expect(await call('DELETE', `/api/pantry/${id}`)).toEqual({
      status: 400,
      body: { error: 'version' },
    });
    expect(await call('DELETE', `/api/pantry/${id}?version=2`)).toMatchObject({ status: 200 });
    expect(await call('DELETE', `/api/pantry/${id}?version=2`)).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
  });

  it('merges equal entries of a location, 409 when there is nothing to merge', async () => {
    const water = { ...rice, name: 'Mehl', foodId: undefined, amount: 1, unit: 'kg' };
    await call('POST', '/api/pantry', { item: water });
    await call('POST', '/api/pantry', { item: water });
    const merged = await call('POST', '/api/pantry/merge', { locationId: water.locationId });
    expect(merged).toMatchObject({ status: 200, body: { merged: 1 } });
    expect(await call('POST', '/api/pantry/merge', { locationId: water.locationId })).toEqual({
      status: 409,
      body: { error: 'nothing' },
    });
    expect(await call('POST', '/api/pantry/merge', { locationId: '' })).toMatchObject({
      status: 400,
    });
  });

  it('answers 422 with findings and 400 for a body of the wrong shape', async () => {
    expect(await call('POST', '/api/pantry', { item: { ...rice, locationId: 'keller' } })).toEqual({
      status: 422,
      body: {
        error: 'invalid',
        findings: [{ level: 'error', path: 'locationId', code: 'unknown-location' }],
      },
    });
    expect(await call('POST', '/api/pantry', { name: 'Reis' })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
  });

  it('consumes part of an item, refuses too much, and answers 400 for a wrong body (V9)', async () => {
    const flour = {
      name: 'Mehl',
      amount: 500,
      unit: 'g',
      locationId: 'vorratsschrank',
      staple: false,
    };
    const { id } = (await call('POST', '/api/pantry', { item: flour })).body as { id: string };
    const path = `/api/pantry/${id}/consume`;
    expect(
      await call('POST', path, { version: 1, choice: { kind: 'all' }, waste: false }, false),
    ).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    });
    expect(await call('POST', path, { version: 1, choice: { kind: 'all' } })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    const tooMuch = { version: 1, choice: { kind: 'left', amount: 600, unit: 'g' }, waste: true };
    expect(await call('POST', path, tooMuch)).toMatchObject({
      status: 422,
      body: { findings: [{ code: 'too-much' }] },
    });
    const half = { version: 1, choice: { kind: 'fraction', left: 0.5 }, waste: true };
    expect(await call('POST', path, half)).toMatchObject({
      status: 200,
      body: { deleted: false, version: 2 },
    });
    const all = { version: 2, choice: { kind: 'all' }, waste: false };
    expect(await call('POST', path, all)).toMatchObject({ status: 200, body: { deleted: true } });
  });

  it('gives the pantry snapshot the last sequence number', async () => {
    await call('POST', '/api/pantry', { item: { ...rice, name: 'Linsen' } });
    const changes = (await call('GET', '/api/changes?since=0')).body as { lastSeq: number };
    const snapshot = pantrySnapshotResponse.parse((await call('GET', '/api/sync/pantry')).body);
    expect(snapshot.seq).toBe(changes.lastSeq);
  });
  it('reads pantry text without AI and commits it in one step', async () => {
    const endpoints: [string, unknown][] = [
      ['/api/pantry/text/preview', { text: 'Reis' }],
      ['/api/pantry/text/commit', { items: [], corrections: [] }],
    ];
    for (const [path, body] of endpoints) {
      expect(await call('POST', path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
    expect(await call('POST', '/api/pantry/text/preview', { text: 'x'.repeat(5001) })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    const preview = await call('POST', '/api/pantry/text/preview', {
      text: '2 kg Kartoffeln, 1 l Milch',
    });
    const { items, ai } = pantryTextPreviewResponse.parse(preview.body);
    expect(ai.used).toBe(false);
    expect(items.map((item) => item.name)).toEqual(['Kartoffeln', 'Milch']);
    const commit = await call('POST', '/api/pantry/text/commit', {
      items: items.map(({ name, amount, unit, locationId }) => ({
        name,
        amount,
        unit,
        locationId,
      })),
      corrections: [],
    });
    expect(commit).toMatchObject({ status: 200, body: { created: 2 } });
    expect(
      await call('POST', '/api/pantry/text/commit', {
        items: [{ name: 'Salz', locationId: 'keller' }],
        corrections: [],
      }),
    ).toMatchObject({ status: 422 });
  });

  it('resets the pantry only for admin with a cookie; the log names no entry (G3)', async () => {
    await call('POST', '/api/pantry', { item: { ...rice, name: 'Geheimrezept' } });
    const send = (headers: Record<string, string>, body: unknown) =>
      fetch(`${origin}/api/pantry/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });
    expect((await send({}, { mode: 'used' })).status).toBe(401);
    expect((await send({ Cookie: memberCookie }, { mode: 'used' })).status).toBe(403);
    expect((await send({ Authorization: `Bearer ${keySecret}` }, { mode: 'used' })).status).toBe(
      403,
    );
    expect((await send({ Cookie: cookie }, { mode: 'nothing' })).status).toBe(400);
    const n = pantryListResponse.parse((await call('GET', '/api/pantry')).body).items.length;
    expect(n).toBeGreaterThan(0);
    const done = await send({ Cookie: cookie }, { mode: 'all' });
    expect(done.status).toBe(200);
    const result = pantryResetResponse.parse(await done.json());
    expect(result.items).toBe(n);
    expect(pantryListResponse.parse((await call('GET', '/api/pantry')).body).items).toEqual([]);
    const lines = logged.filter((line) => line.startsWith('pantry reset'));
    expect(lines).toEqual([
      `pantry reset mode=all items=${String(n)} purchases=${String(result.purchases)} waste=${String(result.waste)}`,
    ]);
    expect(logged.join('\n')).not.toContain('Geheimrezept');
  });
});

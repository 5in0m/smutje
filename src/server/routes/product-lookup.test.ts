// Tests looking up at Open Food Facts over real HTTP with an invented lookup and clock: switch, preview, apply,
// one lookup per second, failures without foreign text (ADR-027).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lookupPreviewResponse, setPriceResponse } from '../../domain/contract/products.ts';
import type { FactsResult } from '../../importers/off/lookup.ts';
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
let clock = 0;
let answer: FactsResult;
/** How many further services the invented lookup asks after the first (each one calls `take`). */
let further = 0;
let asked: string[] = [];
let productId = '';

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

async function setSwitch(on: boolean): Promise<void> {
  const current = (await call('GET', '/api/settings/household')).body as {
    settings: Record<string, unknown>;
    version: number | null;
  };
  const result = await call('PUT', '/api/settings/household', {
    settings: { ...current.settings, openFoodFacts: on },
    version: current.version,
  });
  expect(result.status).toBe(200);
}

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
      offLookup: (code, take) => {
        asked.push(code);
        for (let i = 0; i < further; i += 1) {
          if (!take()) return Promise.resolve({ ok: false, reason: 'slow-down' });
        }
        return Promise.resolve(answer);
      },
      clock: () => clock,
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
  const created = await call('POST', '/api/products', {
    product: { name: '4006381333931', eans: ['4006381333931'] },
  });
  productId = (created.body as { id: string }).id;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  clock += 10_000;
  asked = [];
  further = 0;
  answer = { ok: true, name: 'Hartweizen-Spaghetti', quantity: '500 g', categories: [] };
});

describe('lookup at Open Food Facts over HTTP', () => {
  it('needs a session and the switch', async () => {
    expect((await call('POST', `/api/products/${productId}/lookup`, {}, false)).status).toBe(401);
    await setSwitch(false);
    expect(await call('POST', `/api/products/${productId}/lookup`, {})).toEqual({
      status: 403,
      body: { error: 'off-disabled' },
    });
    expect(
      await call('POST', `/api/products/${productId}/lookup/apply`, { version: 1, name: 'X' }),
    ).toEqual({ status: 403, body: { error: 'off-disabled' } });
    expect(asked).toEqual([]);
  });

  it('shows the preview and applies the ticked fields', async () => {
    await setSwitch(true);
    const preview = await call('POST', `/api/products/${productId}/lookup`, {});
    expect(preview.status).toBe(200);
    expect(lookupPreviewResponse.parse(preview.body)).toEqual({
      code: '4006381333931',
      name: 'Hartweizen-Spaghetti',
      quantity: '500 g',
      pack: { amount: 500, unit: 'g' },
      foodId: null,
    });
    const applied = await call('POST', `/api/products/${productId}/lookup/apply`, {
      version: 1,
      pack: { amount: 500, unit: 'g' },
    });
    expect(applied.status).toBe(200);
    expect(setPriceResponse.parse(applied.body)).toMatchObject({ id: productId, version: 2 });
  });

  it('allows one lookup per second', async () => {
    await setSwitch(true);
    expect((await call('POST', `/api/products/${productId}/lookup`, {})).status).toBe(200);
    expect(await call('POST', `/api/products/${productId}/lookup`, {})).toEqual({
      status: 429,
      body: { error: 'slow-down' },
    });
    expect(asked).toHaveLength(1);
    clock += 1000;
    expect((await call('POST', `/api/products/${productId}/lookup`, {})).status).toBe(200);
  });

  it('tells an unknown code and a failure apart, without anything from Open Food Facts', async () => {
    await setSwitch(true);
    answer = { ok: false, reason: 'not-found' };
    expect(await call('POST', `/api/products/${productId}/lookup`, {})).toEqual({
      status: 404,
      body: { error: 'unknown-code' },
    });
    clock += 1000;
    answer = { ok: false, reason: 'timeout' };
    expect(await call('POST', `/api/products/${productId}/lookup`, {})).toEqual({
      status: 502,
      body: { error: 'off-failed', reason: 'timeout' },
    });
  });

  it('looks up a bare code on its own route (V13)', async () => {
    const path = '/api/products/lookup';
    expect((await call('POST', path, { code: '4006381333931' }, false)).status).toBe(401);
    await setSwitch(true);
    expect(await call('POST', path, { code: 'x' })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });
    const preview = await call('POST', path, { code: '4006381333931' });
    expect(preview.status).toBe(200);
    expect(lookupPreviewResponse.parse(preview.body)).toMatchObject({
      code: '4006381333931',
      name: 'Hartweizen-Spaghetti',
    });
    await setSwitch(false);
    expect(await call('POST', path, { code: '4006381333931' })).toEqual({
      status: 403,
      body: { error: 'off-disabled' },
    });
  });

  it('counts both lookup routes against the same limit (V13)', async () => {
    await setSwitch(true);
    expect((await call('POST', `/api/products/${productId}/lookup`, {})).status).toBe(200);
    expect(await call('POST', '/api/products/lookup', { code: '4006381333931' })).toEqual({
      status: 429,
      body: { error: 'slow-down' },
    });
    expect(asked).toHaveLength(1);
  });

  it('tells which service knew the code (V15)', async () => {
    await setSwitch(true);
    answer = { ok: true, name: 'Minz-Zahnpasta', categories: [], source: 'obf' };
    const preview = await call('POST', '/api/products/lookup', { code: '4012345678901' });
    expect(lookupPreviewResponse.parse(preview.body)).toMatchObject({
      name: 'Minz-Zahnpasta',
      source: 'obf',
    });
  });

  it('counts every request of a tap against the 15 per minute, also the second and third (V15)', async () => {
    await setSwitch(true);
    clock += 61_000; // earlier tests of this file have used the minute
    further = 2; // Open Food Facts, Open Beauty Facts and Open Products Facts: three requests per tap
    for (let tap = 0; tap < 5; tap += 1) {
      expect((await call('POST', '/api/products/lookup', { code: '4012345678901' })).status).toBe(
        200,
      );
      clock += 1000;
    }
    expect(asked).toHaveLength(5);
    // 5 taps used all 15 requests of the minute: the sixth tap goes out nowhere.
    expect(await call('POST', '/api/products/lookup', { code: '4012345678901' })).toEqual({
      status: 429,
      body: { error: 'slow-down' },
    });
    expect(asked).toHaveLength(5);
  });

  it('stops in the middle of a tap when the minute is used up (V15)', async () => {
    await setSwitch(true);
    clock += 61_000;
    further = 2;
    for (let tap = 0; tap < 4; tap += 1) {
      await call('POST', '/api/products/lookup', { code: '4012345678901' });
      clock += 1000;
    }
    // 12 of 15 requests are used; a tap that would need four gets three and is refused at the fourth.
    further = 3;
    expect(await call('POST', '/api/products/lookup', { code: '4012345678901' })).toEqual({
      status: 429,
      body: { error: 'slow-down' },
    });
  });
});

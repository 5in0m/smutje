// Tests the product endpoints over real HTTP with a session: 401, create, read, change, price, delete, in the pantry snapshot (ADR-012).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pantrySnapshotResponse } from '../../domain/contract/pantry.ts';
import { productListResponse, setPriceResponse } from '../../domain/contract/products.ts';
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

const noodles = { name: 'Spaghetti', eans: ['4001234567890'], pack: { amount: 500, unit: 'g' } };
const ID = '00000000-0000-4000-8000-000000000001';

describe('products over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['GET', '/api/products'],
      ['POST', '/api/products', { product: noodles }],
      ['PUT', `/api/products/${ID}`, { product: noodles, version: 1 }],
      ['POST', `/api/products/${ID}/price`, { cents: 199, version: 1 }],
      ['POST', `/api/products/${ID}/ean`, { code: '96385074', version: 1 }],
      ['DELETE', `/api/products/${ID}?version=1`],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('creates with a price, changes, sets the price, and deletes', async () => {
    const created = await call('POST', '/api/products', { product: noodles, cents: 199 });
    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };
    const listed = productListResponse.parse((await call('GET', '/api/products')).body);
    const [entry] = listed.products;
    expect(listed.products).toHaveLength(1);
    expect(entry?.version).toBe(1);
    expect(entry?.product).toMatchObject({ ...noodles, id });
    expect(entry?.product.prices.map((p) => p.cents)).toEqual([199]);

    expect(
      await call('PUT', `/api/products/${id}`, {
        product: { ...noodles, name: 'Spaghetti Nr. 5' },
        version: 1,
      }),
    ).toMatchObject({ status: 200, body: { version: 2 } });
    const price = await call('POST', `/api/products/${id}/price`, { cents: 229, version: 2 });
    expect(price.status).toBe(200);
    expect(setPriceResponse.parse(price.body)).toMatchObject({ id, version: 3 });
    expect(await call('POST', `/api/products/${id}/price`, { cents: 229, version: 2 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 3 },
    });
    expect(await call('POST', `/api/products/${id}/price`, { cents: 2.29, version: 3 })).toEqual({
      status: 400,
      body: { error: 'bad-request' },
    });

    const snapshot = pantrySnapshotResponse.parse((await call('GET', '/api/sync/pantry')).body);
    expect(snapshot.products.map((entry) => entry.product.prices.map((p) => p.cents))).toEqual([
      [199, 229],
    ]);

    expect(await call('DELETE', `/api/products/${id}`)).toEqual({
      status: 400,
      body: { error: 'version' },
    });
    expect(await call('DELETE', `/api/products/${id}?version=3`)).toMatchObject({ status: 200 });
    expect(await call('DELETE', `/api/products/${id}?version=3`)).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
  });

  it('keeps the pack unit and refuses an unknown one with 422 (ADR-048)', async () => {
    const wine = { name: 'Testwein', packUnit: 'flasche', pack: { amount: 750, unit: 'ml' } };
    const created = await call('POST', '/api/products', { product: wine, cents: 499 });
    expect(created.status).toBe(201);
    const listed = productListResponse.parse((await call('GET', '/api/products')).body);
    expect(listed.products.map((entry) => entry.product.packUnit)).toEqual(['flasche']);
    const { id } = created.body as { id: string };
    expect(
      await call('PUT', `/api/products/${id}`, {
        product: { ...wine, packUnit: 'kiste' },
        version: 1,
      }),
    ).toMatchObject({ status: 422 });
  });

  it('adds a barcode in normal form and answers 422 for a bad check digit', async () => {
    const created = await call('POST', '/api/products', { product: { name: 'Linsen' } });
    const { id } = created.body as { id: string };
    const added = await call('POST', `/api/products/${id}/ean`, {
      code: '036000291452',
      version: 1,
    });
    expect(setPriceResponse.parse(added.body)).toMatchObject({ id, version: 2 });
    const listed = productListResponse.parse((await call('GET', '/api/products')).body);
    expect(listed.products.find((e) => e.product.id === id)?.product.eans).toEqual([
      '0036000291452',
    ]);
    expect(
      await call('POST', `/api/products/${id}/ean`, { code: '4006381333932', version: 2 }),
    ).toEqual({
      status: 422,
      body: {
        error: 'invalid',
        findings: [{ level: 'error', path: 'code', code: 'check-digit' }],
      },
    });
  });

  it('answers 422 with findings for a barcode of another product', async () => {
    await call('POST', '/api/products', { product: { name: 'Penne', eans: ['12345678'] } });
    expect(
      await call('POST', '/api/products', { product: { name: 'Fusilli', eans: ['12345678'] } }),
    ).toEqual({
      status: 422,
      body: {
        error: 'invalid',
        findings: [
          { level: 'error', path: 'eans.0', code: 'ean-taken', params: { name: 'Penne' } },
        ],
      },
    });
  });
});

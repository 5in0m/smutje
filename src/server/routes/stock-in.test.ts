// Tests the stock-in endpoints over real HTTP with a session: product by code 200/404/400, booking a basket and sending it again (ADR-012, ADR-026).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bookBasketResponse, productByCodeResponse } from '../../domain/contract/stock-in.ts';
import { stocktakePreviewResponse, stocktakeResponse } from '../../domain/model/stocktake.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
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

const call = (path: string, init: { method?: string; body?: unknown; session?: boolean } = {}) =>
  fetch(`${origin}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.session === false ? {} : { Cookie: cookie }),
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });

describe('stock-in routes', () => {
  it('needs a session', async () => {
    expect((await call('/api/products/by-code/4006381333931', { session: false })).status).toBe(
      401,
    );
  });

  it('answers 200, 404 and 400 for a code', async () => {
    const created = await call('/api/products', {
      method: 'POST',
      body: { product: { name: 'Testnudeln', eans: ['0036000291452'] }, cents: 99 },
    });
    expect(created.status).toBe(201);
    const known = await call('/api/products/by-code/036000291452');
    expect(known.status).toBe(200);
    expect(productByCodeResponse.parse(await known.json()).product.name).toBe('Testnudeln');
    const unknown = await call('/api/products/by-code/96385074');
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: 'unknown-code' });
    const bad = await call('/api/products/by-code/4006381333932');
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: 'bad-code' });
  });

  it('books a basket once and rejects a bad body', async () => {
    const basket = {
      basketId: id(400),
      origin: 'stock-in',
      confirmedAt: '2026-11-21T09:00:00.000Z',
      lines: [
        {
          eventId: id(1),
          code: '96385074',
          name: '96385074',
          newProduct: { code: '96385074' },
          at: '2026-11-21T09:00:00.000Z',
        },
      ],
    };
    const first = await call('/api/pantry/basket', { method: 'POST', body: basket });
    expect(first.status).toBe(200);
    const booked = bookBasketResponse.parse(await first.json());
    expect(booked.booked).toEqual({ purchases: 1, pantryItems: 1 });
    expect(booked.products).toHaveLength(1);
    const again = bookBasketResponse.parse(
      await (await call('/api/pantry/basket', { method: 'POST', body: basket })).json(),
    );
    expect(again).toEqual({
      booked: { purchases: 0, pantryItems: 0 },
      products: booked.products,
      tx: null,
    });
    expect((await call('/api/products/by-code/96385074')).status).toBe(200);
    const bad = await call('/api/pantry/basket', {
      method: 'POST',
      body: { ...basket, lines: [] },
    });
    expect(bad.status).toBe(400);
  });

  it('previews and applies a stocktake, refuses an unknown location', async () => {
    const made = await call('/api/pantry', {
      method: 'POST',
      body: { item: { name: 'Milch', locationId: 'kuehlschrank', staple: false } },
    });
    expect(made.status).toBe(201);
    const body = { locationId: 'kuehlschrank', kept: [], added: [] };
    expect(
      (await call('/api/pantry/stocktake/preview', { method: 'POST', session: false, body }))
        .status,
    ).toBe(401);
    const preview = await call('/api/pantry/stocktake/preview', { method: 'POST', body });
    expect(preview.status).toBe(200);
    expect(stocktakePreviewResponse.parse(await preview.json()).remove.map((i) => i.name)).toEqual([
      'Milch',
    ]);
    const done = await call('/api/pantry/stocktake', { method: 'POST', body });
    expect(stocktakeResponse.parse(await done.json())).toMatchObject({ removed: 1, created: 0 });
    const bad = await call('/api/pantry/stocktake', {
      method: 'POST',
      body: { ...body, locationId: 'keller' },
    });
    expect(bad.status).toBe(422);
    expect((await call('/api/pantry/stocktake', { method: 'POST', body: {} })).status).toBe(400);
  });
});

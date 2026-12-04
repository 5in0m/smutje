// Tests the evaluation endpoint over real HTTP with a session: 401, range checks, purchases of the range (ADR-035).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { purchasesResponse } from '../../domain/contract/stats.ts';
import type { Purchase } from '../../domain/model/schema.ts';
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

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const purchase = (n: number, date: string): Purchase => ({
  id: id(n),
  date,
  name: 'Zwiebeln',
  foodId: 'zwiebel',
  amount: 1,
  unit: 'kg',
  origin: 'shopping',
});

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(6);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  data.documents.write(
    { command: 'test.seed', by: 'system', at: '2026-11-20T10:00:00.000Z' },
    [purchase(1, '2026-11-02'), purchase(2, '2026-11-19'), purchase(3, '2026-09-30')].map(
      (doc) => ({ type: 'put', kind: 'purchase', id: doc.id, expectedVersion: null, data: doc }),
    ),
  );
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

async function get(path: string, withSession = true): Promise<{ status: number; body: unknown }> {
  const response = await fetch(origin + path, { headers: withSession ? { Cookie: cookie } : {} });
  return { status: response.status, body: await response.json() };
}

describe('evaluation over HTTP', () => {
  it('answers 401 without a session', async () => {
    expect(await get('/api/stats/purchases?from=2026-11-01&to=2026-11-20', false)).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    });
  });

  it('answers 400 for a missing, wrong or reversed range', async () => {
    for (const query of [
      '',
      '?from=2026-11-01',
      '?from=2026-11-01&to=morgen',
      '?from=2026-11-20&to=2026-11-01',
    ]) {
      expect(await get(`/api/stats/purchases${query}`)).toEqual({
        status: 400,
        body: { error: 'range' },
      });
    }
  });

  it('returns the purchases of the range, newest first', async () => {
    const answer = await get('/api/stats/purchases?from=2026-10-22&to=2026-11-20');
    expect(answer.status).toBe(200);
    const body = purchasesResponse.parse(answer.body);
    expect(body.purchases.map((p) => p.id)).toEqual([id(2), id(1)]);
    expect(body.truncated).toBe(false);
  });
});

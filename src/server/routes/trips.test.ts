// Tests the shopping trip endpoints over real HTTP with a session: 401, create, skip, change, delete, findings, in the plan snapshot (T1).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { planSnapshotResponse } from '../../domain/contract/plan.ts';
import { tripListResponse } from '../../domain/contract/trips.ts';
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

const saturday = { date: '2026-11-28', time: '10:00', minutes: 60, repeatWeekly: true };
const ID = '00000000-0000-4000-8000-000000000001';

describe('shopping trips over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['GET', '/api/trips'],
      ['POST', '/api/trips', { trip: saturday }],
      ['PUT', `/api/trips/${ID}`, { trip: saturday, version: 1 }],
      ['POST', `/api/trips/${ID}/skip`, { date: '2026-12-05', version: 1 }],
      ['DELETE', `/api/trips/${ID}?version=1`],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('creates, skips, changes and deletes; the plan snapshot carries the trips', async () => {
    const created = await call('POST', '/api/trips', { trip: saturday });
    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };
    const listed = tripListResponse.parse((await call('GET', '/api/trips')).body);
    expect(listed).toEqual({ trips: [{ trip: { ...saturday, id }, version: 1 }], invalid: 0 });

    expect(
      await call('POST', `/api/trips/${id}/skip`, { date: '2026-12-06', version: 1 }),
    ).toMatchObject({ status: 422, body: { findings: [{ code: 'not-an-occurrence' }] } });
    expect(
      await call('POST', `/api/trips/${id}/skip`, { date: '2026-12-05', version: 1 }),
    ).toMatchObject({ status: 200, body: { version: 2 } });

    const snapshot = planSnapshotResponse.parse((await call('GET', '/api/sync/plan')).body);
    expect(snapshot.trips).toEqual([
      { trip: { ...saturday, id, skip: ['2026-12-05'] }, version: 2 },
    ]);

    expect(
      await call('PUT', `/api/trips/${id}`, { trip: { ...saturday, time: '09:00' }, version: 2 }),
    ).toMatchObject({ status: 200, body: { version: 3 } });
    expect(await call('PUT', `/api/trips/${id}`, { trip: saturday, version: 1 })).toEqual({
      status: 409,
      body: { error: 'conflict', actualVersion: 3 },
    });
    expect(
      await call('PUT', `/api/trips/${id}`, {
        trip: { ...saturday, until: '2026-11-01' },
        version: 3,
      }),
    ).toMatchObject({ status: 422, body: { findings: [{ path: 'until', code: 'trip-until' }] } });

    expect(await call('DELETE', `/api/trips/${id}`)).toEqual({
      status: 400,
      body: { error: 'version' },
    });
    expect(await call('DELETE', `/api/trips/${id}?version=3`)).toMatchObject({ status: 200 });
    expect(await call('DELETE', `/api/trips/${id}?version=3`)).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
  });
});

// Tests the endpoints of special days and birthdays over real HTTP with a session: 401, create, change, delete, findings, birthday at the person, in the plan snapshot (T3).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { planSnapshotResponse } from '../../domain/contract/plan.ts';
import { occasionListResponse } from '../../domain/contract/occasions.ts';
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

const party = {
  title: 'Mitbringparty',
  typeId: 'mitbringparty',
  date: '2026-12-12',
  repeat: 'once',
};
const ID = '00000000-0000-4000-8000-000000000001';

describe('special days over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['GET', '/api/occasions'],
      ['POST', '/api/occasions', { occasion: party }],
      ['PUT', `/api/occasions/${ID}`, { occasion: party, version: 1 }],
      ['DELETE', `/api/occasions/${ID}?version=1`],
      ['PUT', `/api/people/${ID}/birthday`, { birthday: null, version: 1 }],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('creates, changes and deletes; the plan snapshot carries the occasions', async () => {
    const created = await call('POST', '/api/occasions', { occasion: party });
    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };
    const listed = occasionListResponse.parse((await call('GET', '/api/occasions')).body);
    expect(listed).toEqual({ occasions: [{ occasion: { ...party, id }, version: 1 }], invalid: 0 });
    expect(
      await call('PUT', `/api/occasions/${id}`, {
        occasion: { ...party, typeId: 'nix' },
        version: 1,
      }),
    ).toMatchObject({
      status: 422,
      body: { findings: [{ path: 'typeId', code: 'unknown-type' }] },
    });
    expect(
      await call('PUT', `/api/occasions/${id}`, { occasion: { ...party, guests: 8 }, version: 1 }),
    ).toMatchObject({ status: 200, body: { version: 2 } });
    const snapshot = planSnapshotResponse.parse((await call('GET', '/api/sync/plan')).body);
    expect(snapshot.occasions).toEqual([{ occasion: { ...party, id, guests: 8 }, version: 2 }]);
    expect(await call('DELETE', `/api/occasions/${id}?version=2`)).toMatchObject({ status: 200 });
    expect(await call('DELETE', `/api/occasions/${id}?version=2`)).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
  });

  it('sets the birthday of a person', async () => {
    const people = (await call('GET', '/api/people')).body as {
      people: { id: string; version: number }[];
    };
    const person = people.people[0];
    if (person === undefined) throw new Error('person');
    expect(
      await call('PUT', `/api/people/${person.id}/birthday`, {
        birthday: { month: 2, day: 30 },
        version: person.version,
      }),
    ).toMatchObject({ status: 422, body: { findings: [{ path: 'birthday', code: 'birthday' }] } });
    expect(
      await call('PUT', `/api/people/${person.id}/birthday`, {
        birthday: { month: 5, day: 3 },
        version: person.version,
      }),
    ).toMatchObject({ status: 200 });
    const snapshot = planSnapshotResponse.parse((await call('GET', '/api/sync/plan')).body);
    expect(snapshot.birthdays).toEqual([
      { personId: person.id, name: 'Crew', birthday: { month: 5, day: 3 } },
    ]);
  });
});

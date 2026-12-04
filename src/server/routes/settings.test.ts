// Tests the household settings over real HTTP: every account reads, only admin changes, conflict and findings (ADR-008, ADR-032).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { householdResponse, ignoredTermsResponse } from '../../domain/contract/settings.ts';
import { defaultSettings } from '../../domain/model/settings.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const { aiMonthlyBudgetEur, aiPlanning, ...household } = defaultSettings;
let server: Server;
let origin: string;
let adminCookie: string;
let memberCookie: string;

const cookieOf = (response: Response): string =>
  (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

async function call(
  method: string,
  path: string,
  cookie: string | undefined,
  body?: unknown,
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = cookie === undefined ? {} : { Cookie: cookie };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(origin + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
}

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(7);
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
      login: 'kapitaen',
      name: 'Kapitän',
      password: 'erfundenes-passwort-1',
    }),
  });
  adminCookie = cookieOf(setup);
  const added = await data.auth.addAccount('matrose', 'Matrose', 'test');
  if (!added.ok) throw new Error('no account');
  const login = await fetch(`${origin}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'matrose', password: added.password }),
  });
  memberCookie = cookieOf(login);
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe('household settings', () => {
  it('needs a session', async () => {
    expect((await call('GET', '/api/settings/household', undefined)).status).toBe(401);
    expect(
      (
        await call('PUT', '/api/settings/household', undefined, {
          settings: household,
          version: null,
        })
      ).status,
    ).toBe(401);
  });

  it('lets a member read but not change', async () => {
    const read = await call('GET', '/api/settings/household', memberCookie);
    expect(read).toEqual({ status: 200, body: { settings: household, version: null } });
    expect(householdResponse.safeParse(read.body).success).toBe(true);
    expect(
      await call('PUT', '/api/settings/household', memberCookie, {
        settings: { ...household, householdPersons: 3 },
        version: null,
      }),
    ).toEqual({ status: 403, body: { error: 'forbidden' } });
  });

  it('lets admin change, with conflict, findings and bad requests', async () => {
    const changed = { ...household, householdPersons: 3 };
    const saved = await call('PUT', '/api/settings/household', adminCookie, {
      settings: changed,
      version: null,
    });
    expect(saved).toMatchObject({ status: 200, body: { version: 1 } });
    expect(await call('GET', '/api/settings/household', memberCookie)).toEqual({
      status: 200,
      body: { settings: changed, version: 1 },
    });
    expect(await call('GET', '/api/settings', memberCookie)).toEqual({
      status: 200,
      body: { settings: { ...changed, aiMonthlyBudgetEur, aiPlanning } },
    });
    expect(
      await call('PUT', '/api/settings/household', adminCookie, { settings: changed, version: 5 }),
    ).toEqual({ status: 409, body: { error: 'conflict', actualVersion: 1 } });
    expect(
      await call('PUT', '/api/settings/household', adminCookie, {
        settings: { ...changed, soonDays: 99 },
        version: 1,
      }),
    ).toMatchObject({ status: 422, body: { findings: [{ path: 'soonDays' }] } });
    expect(
      (await call('PUT', '/api/settings/household', adminCookie, { settings: changed })).status,
    ).toBe(400);
  });
});

describe('ignored terms', () => {
  it('needs a session', async () => {
    expect((await call('GET', '/api/settings/ignored-terms', undefined)).status).toBe(401);
    expect(
      (await call('PUT', '/api/settings/ignored-terms', undefined, { terms: [], version: null }))
        .status,
    ).toBe(401);
  });

  it('lets every account read and change, with conflict, findings and bad request', async () => {
    const before = await call('GET', '/api/settings/ignored-terms', memberCookie);
    expect(ignoredTermsResponse.safeParse(before.body).success).toBe(true);
    const version = (before.body as { version: number | null }).version;
    const saved = await call('PUT', '/api/settings/ignored-terms', memberCookie, {
      terms: [' Wasser', 'wasser', ''],
      version,
    });
    expect(saved.status).toBe(200);
    expect(await call('GET', '/api/settings/ignored-terms', adminCookie)).toEqual({
      status: 200,
      body: { terms: ['wasser'], version: (version ?? 0) + 1 },
    });
    expect(
      await call('PUT', '/api/settings/ignored-terms', memberCookie, { terms: [], version }),
    ).toMatchObject({ status: 409, body: { error: 'conflict' } });
    const tooMany = Array.from(
      { length: 201 },
      (_, i) =>
        `begriff ${i.toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[Number(d)] ?? 'q')}`,
    );
    const bad = await call('PUT', '/api/settings/ignored-terms', memberCookie, {
      terms: tooMany,
      version: (version ?? 0) + 1,
    });
    expect(bad.status).toBe(422);
    expect(
      (await call('PUT', '/api/settings/ignored-terms', memberCookie, { terms: 'wasser' })).status,
    ).toBe(400);
  });
});

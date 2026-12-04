// Tests Google Calendar and the waiting changes over real HTTP with an invented Google (never the network): admin only, no key, public address, state, way back, no secret or token in any answer or log line, apply over HTTP (T6, ADR-040).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { recordChanges } from '../../app/calendar-changes.ts';
import { createPlanEntry } from '../../app/plan.ts';
import { calendarChangesResponse, googleResponse } from '../../domain/contract/connections.ts';
import type { GoogleApi } from '../../domain/ports.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData, type AppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const CLIENT_SECRET = 'erfunden-client-geheimnis-0815';
const ACCESS = 'ya29.erfunden-zugang-0815';
const REFRESH = '1//erfunden-erneuern-0815';
const AUTH_CODE = 'erfundener-code-0815';
const PUBLIC = 'https://smutje.example';

const json = { 'Content-Type': 'application/json' };
const cookieOf = (response: Response) =>
  (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

const exchanged: { code: string; codeVerifier: string; redirectUri: string }[] = [];
const google = {
  exchangeCode: (
    _client: unknown,
    input: { code: string; codeVerifier: string; redirectUri: string },
  ) => {
    exchanged.push(input);
    return Promise.resolve({
      ok: true as const,
      value: { accessToken: ACCESS, expiresAt: '2026-12-02T11:00:00.000Z', refreshToken: REFRESH },
    });
  },
  revoke: () => Promise.resolve(true),
} as unknown as GoogleApi;

interface Running {
  server: Server;
  origin: string;
  data: AppData;
  admin: string;
  member: string;
  key: string;
  log: string[];
  bodies: string[];
}

async function startWith(publicUrl: string | undefined): Promise<Running> {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const dataKey = new Uint8Array(32).fill(9);
  checkDataKey(db, createDataCipher(dataKey));
  const data = createAppData(db, dataKey, createPasswordHasher(1024));
  const log: string[] = [];
  const server = createAppServer({
    routes: createRoutes(data, {
      setupCode: CODE,
      publicUrl,
      google,
      log: (line) => log.push(line),
      clock: () => Date.parse('2026-12-02T10:00:00.000Z'),
      today: () => '2026-12-02',
    }),
    staticRoot: '.',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const setup = await fetch(`${origin}/api/setup`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      setupCode: CODE,
      login: 'crew',
      name: 'Crew',
      password: 'erfundenes-passwort-1',
    }),
  });
  const admin = cookieOf(setup);
  const adminId = data.accounts.findByLogin('crew')?.id ?? '';
  const added = await data.auth.addAccount('matrose', 'Matrose', adminId);
  if (!added.ok) throw new Error('no member');
  const login = await fetch(`${origin}/api/login`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ login: 'matrose', password: added.password }),
  });
  const created = await fetch(`${origin}/api/keys`, {
    method: 'POST',
    headers: { ...json, Cookie: admin },
    body: JSON.stringify({ name: 'iPhone', template: 'shortcut-import' }),
  });
  const key = ((await created.json()) as { secret: string }).secret;
  return { server, origin, data, admin, member: cookieOf(login), key, log, bodies: [] };
}

let run: Running;
let plain: Running;

beforeAll(async () => {
  run = await startWith(PUBLIC);
  plain = await startWith(undefined);
});
afterAll(async () => {
  for (const r of [run, plain]) {
    r.server.closeAllConnections();
    await new Promise((resolve) => r.server.close(resolve));
  }
});

async function call(
  r: Running,
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: unknown,
) {
  const response = await fetch(r.origin + path, {
    method,
    redirect: 'manual',
    headers: { ...headers, ...(body === undefined ? {} : json) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  r.bodies.push(text, response.headers.get('location') ?? '');
  return {
    status: response.status,
    body: text === '' ? null : (JSON.parse(text) as unknown),
    location: response.headers.get('location'),
  };
}

const adminCalls: [string, string, unknown?][] = [
  ['GET', '/api/connections/google'],
  [
    'PUT',
    '/api/connections/google/client',
    { clientId: 'erfunden-client-id', clientSecret: CLIENT_SECRET },
  ],
  ['PUT', '/api/connections/google', { enabled: false }],
  ['POST', '/api/connections/google/start', {}],
  ['POST', '/api/connections/google/disconnect', {}],
  ['POST', '/api/connections/google/sync', {}],
];

describe('Google connection over HTTP', () => {
  it('answers 403 to a member and to an API key on every admin route', async () => {
    for (const [method, path, body] of adminCalls) {
      expect((await call(run, method, path, { Cookie: run.member }, body)).status, path).toBe(403);
      expect(
        (await call(run, method, path, { Authorization: `Bearer ${run.key}` }, body)).status,
        path,
      ).toBe(403);
    }
  });

  it('start without an https public address is 409 and the view has no redirect address', async () => {
    await call(
      plain,
      'PUT',
      '/api/connections/google/client',
      { Cookie: plain.admin },
      { clientId: 'erfunden-client-id', clientSecret: CLIENT_SECRET },
    );
    expect(
      await call(plain, 'POST', '/api/connections/google/start', { Cookie: plain.admin }, {}),
    ).toMatchObject({
      status: 409,
      body: { error: 'public-url' },
    });
    const view = await call(plain, 'GET', '/api/connections/google', { Cookie: plain.admin });
    expect(
      (view.body as { google: Record<string, unknown> }).google['redirectUri'],
    ).toBeUndefined();
  });

  it('connects: start, way back with the right state, a wrong state goes to error', async () => {
    await call(
      run,
      'PUT',
      '/api/connections/google/client',
      { Cookie: run.admin },
      { clientId: 'erfunden-client-id', clientSecret: CLIENT_SECRET },
    );
    const started = await call(
      run,
      'POST',
      '/api/connections/google/start',
      { Cookie: run.admin },
      {},
    );
    const url = new URL((started.body as { url: string }).url);
    expect(url.searchParams.get('redirect_uri')).toBe(`${PUBLIC}/api/connections/google/callback`);
    const state = url.searchParams.get('state') ?? '';
    const wrong = await call(
      run,
      'GET',
      `/api/connections/google/callback?code=${AUTH_CODE}&state=falsch`,
      {},
    );
    expect([wrong.status, wrong.location]).toEqual([
      303,
      '/einstellungen/anbindungen?google=error',
    ]);
    const ok = await call(
      run,
      'GET',
      `/api/connections/google/callback?code=${AUTH_CODE}&state=${state}`,
      {},
    );
    expect([ok.status, ok.location]).toEqual([303, '/einstellungen/anbindungen?google=ok']);
    expect(exchanged[0]?.code).toBe(AUTH_CODE);
    // The state is used up.
    const again = await call(
      run,
      'GET',
      `/api/connections/google/callback?code=${AUTH_CODE}&state=${state}`,
      {},
    );
    expect(again.location).toBe('/einstellungen/anbindungen?google=error');
    const view = await call(run, 'GET', '/api/connections/google', { Cookie: run.admin });
    expect(googleResponse.safeParse(view.body).success).toBe(true);
    expect(view.body).toMatchObject({
      google: { configured: true, connected: true, enabled: true, clientIdHint: 'erfunden…' },
    });
  });

  it('asks for the right for Tasks only on request, and refuses the switch without it (T9)', async () => {
    const scopeOf = async (body: unknown) => {
      const started = await call(
        run,
        'POST',
        '/api/connections/google/start',
        { Cookie: run.admin },
        body,
      );
      return new URL((started.body as { url: string }).url).searchParams.get('scope');
    };
    expect(await scopeOf({})).toBe('https://www.googleapis.com/auth/calendar.app.created');
    expect(await scopeOf({ tasks: true })).toContain('https://www.googleapis.com/auth/tasks');
    expect(
      (await call(run, 'POST', '/api/connections/google/start', { Cookie: run.admin }, { x: 1 }))
        .status,
    ).toBe(400);
    const view = await call(run, 'GET', '/api/connections/google', { Cookie: run.admin });
    expect(view.body).toMatchObject({ google: { tasks: { enabled: false, granted: false } } });
    // The fake consent gave no scopes, so the switch is refused.
    const refused = await call(
      run,
      'PUT',
      '/api/connections/google',
      { Cookie: run.admin },
      { tasksEnabled: true },
    );
    expect(refused.status).toBe(422);
  });

  it('a waiting change is listed and applied over HTTP by any account', async () => {
    const ctx = {
      by: 'test',
      now: '2026-12-02T10:00:00.000Z',
      newId: () => '00000000-0000-4000-8000-000000000077',
    };
    const entry = createPlanEntry(
      run.data.documents,
      { ...ctx, newId: () => '00000000-0000-4000-8000-000000000066' },
      {
        date: '2026-12-03',
        mealId: 'abend',
        text: 'Linsensuppe',
        persons: 2,
        time: '18:00',
        minutes: 45,
      },
    );
    expect(entry.ok).toBe(true);
    recordChanges(run.data.documents, ctx, 'google', [
      {
        key: 'meal-00000000-0000-4000-8000-000000000066',
        kind: 'move',
        remoteId: 'r1',
        before: { date: '2026-12-03', time: '18:00', minutes: 45, summary: 'Abend: Linsensuppe' },
        after: { date: '2026-12-04', time: '19:00', minutes: 45, summary: 'Abend: Linsensuppe' },
      },
    ]);
    const listed = await call(run, 'GET', '/api/calendar/changes', { Cookie: run.member });
    expect(calendarChangesResponse.safeParse(listed.body).success).toBe(true);
    expect(listed.body).toMatchObject({
      changes: [{ id: '00000000-0000-4000-8000-000000000077', kind: 'move', status: 'ok' }],
    });
    const applied = await call(
      run,
      'POST',
      '/api/calendar/changes/00000000-0000-4000-8000-000000000077/apply',
      { Cookie: run.member },
      {},
    );
    expect(applied.status).toBe(200);
    expect((await call(run, 'GET', '/api/calendar/changes', { Cookie: run.member })).body).toEqual({
      changes: [],
    });
  });

  it('disconnects; no answer and no log line holds secret, token or code', async () => {
    expect(
      (await call(run, 'POST', '/api/connections/google/disconnect', { Cookie: run.admin }, {}))
        .body,
    ).toMatchObject({
      google: { connected: false, enabled: false },
    });
    const all = [...run.bodies, ...plain.bodies, ...run.log, ...plain.log].join('\n');
    for (const secret of [CLIENT_SECRET, ACCESS, REFRESH]) expect(all).not.toContain(secret);
    expect(run.log.join('\n')).not.toContain(AUTH_CODE);
  });
});

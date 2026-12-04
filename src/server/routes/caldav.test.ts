// Tests CalDAV on the page „Anbindungen“ over real HTTP with an invented server (never the network): admin only, no key, connect with calendars, wrong password, home network, pick, disconnect; the password in no answer and no log line (T7, ADR-041).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { caldavResponse } from '../../domain/contract/connections.ts';
import type { CaldavAccess, CaldavApi } from '../../domain/ports.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData, type AppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const PASSWORD = 'erfunden-app-passwort-0815';
const HOME = 'https://dav.example.test/calendars/haushalt/';
const json = { 'Content-Type': 'application/json' };
const cookieOf = (response: Response) =>
  (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

const seen: CaldavAccess[] = [];
const caldav: CaldavApi = {
  discover: (access) => {
    seen.push(access);
    if (access.password !== PASSWORD) return Promise.resolve({ ok: false, reason: 'auth' });
    return Promise.resolve({
      ok: true,
      value: { home: HOME, calendars: [{ href: `${HOME}home/`, name: 'Zuhause' }] },
    });
  },
  createCalendar: (_a, home, name) =>
    Promise.resolve({ ok: true, value: { href: `${home}smutje/`, name } }),
  listChanges: () =>
    Promise.resolve({ ok: true, value: { events: [], full: true, present: [], syncToken: '1' } }),
  putEvent: () => Promise.resolve({ ok: true, value: { etag: '"1"' } }),
  deleteEvent: () => Promise.resolve({ ok: true, value: null }),
};

let server: Server;
let origin: string;
let data: AppData;
let admin: string;
let member: string;
let key: string;
const log: string[] = [];
const bodies: string[] = [];

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const dataKey = new Uint8Array(32).fill(9);
  checkDataKey(db, createDataCipher(dataKey));
  data = createAppData(db, dataKey, createPasswordHasher(1024));
  server = createAppServer({
    routes: createRoutes(data, {
      setupCode: CODE,
      publicUrl: undefined,
      caldav,
      log: (line) => log.push(line),
      clock: () => Date.parse('2026-12-02T10:00:00.000Z'),
      today: () => '2026-12-02',
    }),
    staticRoot: '.',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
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
  admin = cookieOf(setup);
  const adminId = data.accounts.findByLogin('crew')?.id ?? '';
  const added = await data.auth.addAccount('matrose', 'Matrose', adminId);
  if (!added.ok) throw new Error('no member');
  const login = await fetch(`${origin}/api/login`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ login: 'matrose', password: added.password }),
  });
  member = cookieOf(login);
  const created = await fetch(`${origin}/api/keys`, {
    method: 'POST',
    headers: { ...json, Cookie: admin },
    body: JSON.stringify({ name: 'iPhone', template: 'shortcut-import' }),
  });
  key = ((await created.json()) as { secret: string }).secret;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

async function call(method: string, path: string, headers: Record<string, string>, body?: unknown) {
  const response = await fetch(origin + path, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : json) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  bodies.push(text);
  return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) };
}

const connectBody = (password: string, url = 'https://dav.example.test/') => ({
  url,
  username: 'haushalt',
  password,
  allowPrivateHost: false,
});

describe('CalDAV over HTTP', () => {
  it('answers 403 to a member and to an API key on every admin route', async () => {
    const routes: [string, string, unknown?][] = [
      ['GET', '/api/connections/caldav'],
      ['POST', '/api/connections/caldav', connectBody(PASSWORD)],
      ['POST', '/api/connections/caldav/calendar', { create: true }],
      ['PUT', '/api/connections/caldav', { enabled: false }],
      ['POST', '/api/connections/caldav/sync', {}],
      ['POST', '/api/connections/caldav/disconnect', {}],
    ];
    for (const [method, path, body] of routes) {
      expect((await call(method, path, { Cookie: member }, body)).status, path).toBe(403);
      expect(
        (await call(method, path, { Authorization: `Bearer ${key}` }, body)).status,
        path,
      ).toBe(403);
    }
  });

  it('a wrong password is 422 auth; http without the switch is 422 private', async () => {
    expect(
      await call('POST', '/api/connections/caldav', { Cookie: admin }, connectBody('falsch')),
    ).toEqual({
      status: 422,
      body: { error: 'auth' },
    });
    expect(
      await call(
        'POST',
        '/api/connections/caldav',
        { Cookie: admin },
        connectBody(PASSWORD, 'http://nas.local/dav'),
      ),
    ).toEqual({ status: 422, body: { error: 'private' } });
  });

  it('connects, lists the calendars, creates „Smutje“, syncs and disconnects', async () => {
    const connected = await call(
      'POST',
      '/api/connections/caldav',
      { Cookie: admin },
      connectBody(PASSWORD),
    );
    expect(connected.status).toBe(200);
    const parsed = caldavResponse.parse(connected.body);
    expect(parsed.calendars).toEqual([{ href: `${HOME}home/`, name: 'Zuhause' }]);
    expect(parsed.caldav).toMatchObject({
      configured: true,
      connected: false,
      usernameHint: 'hau…',
    });
    const picked = await call(
      'POST',
      '/api/connections/caldav/calendar',
      { Cookie: admin },
      {
        create: true,
      },
    );
    expect(caldavResponse.parse(picked.body).caldav).toMatchObject({
      connected: true,
      enabled: true,
      calendarName: 'Smutje',
    });
    expect((await call('POST', '/api/connections/caldav/sync', { Cookie: admin }, {})).status).toBe(
      200,
    );
    const gone = await call('POST', '/api/connections/caldav/disconnect', { Cookie: admin }, {});
    expect(caldavResponse.parse(gone.body).caldav.configured).toBe(false);
  });

  it('never shows the password in an answer or a log line, and stores it encrypted', async () => {
    await call('POST', '/api/connections/caldav', { Cookie: admin }, connectBody(PASSWORD));
    expect(seen.some((a) => a.password === PASSWORD)).toBe(true);
    for (const text of [...bodies, ...log]) expect(text).not.toContain(PASSWORD);
    const raw = JSON.stringify(
      data.db.prepare("SELECT * FROM documents WHERE kind = 'connection'").all(),
    );
    expect(raw).not.toContain(PASSWORD);
  });
});

// Tests the calendar routes over real HTTP: the feed only with a calendar-feed key in the address, never by header or on another route, the key never in the log; the .ics file with a session, its range limit and one item (T2, ADR-023, ADR-032).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPlanEntry } from '../../app/plan.ts';
import { createKeyResponse } from '../../domain/contract/keys.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData, type AppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const ENTRY = '00000000-0000-4000-8000-000000000071';
const FEED_OPTIONS = { categories: ['meals', 'shopping'], details: 'title', cookAlarm: false };
let server: Server;
let origin: string;
let cookie: string;
let data: AppData;
const logged: string[] = [];

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(9);
  checkDataKey(db, createDataCipher(key));
  data = createAppData(db, key, createPasswordHasher(1024));
  const created = createPlanEntry(
    data.documents,
    { by: 'system', now: '2026-12-02T10:00:00.000Z', newId: () => ENTRY },
    { date: '2026-12-05', mealId: 'abend', text: 'Linsensuppe vom Abo', persons: 2 },
  );
  expect(created.ok).toBe(true);
  server = createAppServer({
    routes: createRoutes(data, {
      setupCode: CODE,
      publicUrl: undefined,
      today: () => '2026-12-02',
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
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

async function newKey(
  template: string,
  options?: unknown,
): Promise<{ id: string; secret: string }> {
  const response = await fetch(`${origin}/api/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ name: 'Abo', template, ...(options === undefined ? {} : { options }) }),
  });
  expect(response.status).toBe(201);
  const created = createKeyResponse.parse(await response.json());
  return { id: created.key.id, secret: created.secret };
}

const feed = (secret: string, headers: Record<string, string> = {}) =>
  fetch(`${origin}/api/calendar/feed.ics?key=${encodeURIComponent(secret)}`, { headers });

describe('keys with options', () => {
  it('refuses calendar-feed without options and shortcut-import with options', async () => {
    const post = (body: unknown) =>
      fetch(`${origin}/api/keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify(body),
      });
    const without = await post({ name: 'Abo', template: 'calendar-feed' });
    expect(without.status).toBe(422);
    expect(await without.json()).toMatchObject({ error: 'invalid' });
    const withOptions = await post({
      name: 'K',
      template: 'shortcut-import',
      options: FEED_OPTIONS,
    });
    expect(withOptions.status).toBe(422);
    expect(await withOptions.json()).toMatchObject({ error: 'invalid' });
  });
});

describe('GET /api/calendar/feed.ics', () => {
  it('answers a calendar-feed key in the address with the plan as text/calendar', async () => {
    const { secret } = await newKey('calendar-feed', FEED_OPTIONS);
    const response = await feed(secret);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('set-cookie')).toBeNull();
    const text = await response.text();
    expect(text).toContain('BEGIN:VCALENDAR\r\n');
    expect(text).toContain('SUMMARY:Abend: Linsensuppe vom Abo\r\n');
    expect(text).toContain(`UID:meal-${ENTRY}@smutje\r\n`);
    expect(text).toContain('DTSTART:20261205T170000Z\r\n');
  });

  it('shows special days a year ahead, a birthday only as „Geburtstag“ (T3)', async () => {
    const people = (await (
      await fetch(`${origin}/api/people`, { headers: { Cookie: cookie } })
    ).json()) as { people: { id: string; version: number }[] };
    const crew = people.people[0];
    if (crew === undefined) throw new Error('person');
    const set = await fetch(`${origin}/api/people/${crew.id}/birthday`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ birthday: { month: 9, day: 1, year: 1990 }, version: crew.version }),
    });
    expect(set.status).toBe(200);
    const { secret } = await newKey('calendar-feed', {
      ...FEED_OPTIONS,
      categories: ['occasions'],
    });
    const text = await (await feed(secret)).text();
    expect(text).toContain('SUMMARY:Geburtstag\r\n');
    expect(text).toContain('DTSTART;VALUE=DATE:20270901\r\n');
    expect(text).toContain('SUMMARY:Neujahr\r\n');
    expect(text).not.toContain('Linsensuppe');
    for (const secretText of ['Crew', '(37)', crew.id]) expect(text).not.toContain(secretText);
  });

  it('refuses the same key in the Authorization header, and a cookie', async () => {
    const { secret } = await newKey('calendar-feed', FEED_OPTIONS);
    const byHeader = await fetch(`${origin}/api/calendar/feed.ics`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    expect(byHeader.status).toBe(401);
    expect((await feed(secret, { Authorization: `Bearer ${secret}` })).status).toBe(401);
    const byCookie = await fetch(`${origin}/api/calendar/feed.ics`, {
      headers: { Cookie: cookie },
    });
    expect(byCookie.status).toBe(401);
  });

  it('refuses a shortcut-import key with 403', async () => {
    const { secret } = await newKey('shortcut-import');
    expect((await feed(secret)).status).toBe(403);
  });

  it('never reads ?key= on another route', async () => {
    const { secret } = await newKey('calendar-feed', FEED_OPTIONS);
    const response = await fetch(`${origin}/api/plan?key=${secret}`);
    expect(response.status).toBe(401);
    const trips = await fetch(`${origin}/api/trips?key=${secret}`);
    expect(trips.status).toBe(401);
  });

  it('refuses a revoked key', async () => {
    const { id, secret } = await newKey('calendar-feed', FEED_OPTIONS);
    const revoke = await fetch(`${origin}/api/keys/${id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    expect(revoke.status).toBe(204);
    expect((await feed(secret)).status).toBe(401);
  });

  it('never logs more of a key than smk_ and four characters', async () => {
    const spies = (['log', 'info', 'warn', 'error'] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation(() => undefined),
    );
    const { secret } = await newKey('calendar-feed', FEED_OPTIONS);
    await feed(secret);
    await feed(`${secret.slice(0, -1)}x`);
    await fetch(`${origin}/api/calendar/feed.ics?key=smk_kaputt`);
    const lines = [
      ...logged,
      ...spies.flatMap((spy) => spy.mock.calls.map((call) => call.map(String).join(' '))),
    ];
    for (const spy of spies) spy.mockRestore();
    for (const line of lines) {
      expect(line).not.toContain(secret.slice(0, 9));
      expect(line).not.toContain('key=');
    }
  });
});

describe('GET /api/calendar/export.ics', () => {
  const exportIcs = (query: string, headers: Record<string, string> = { Cookie: cookie }) =>
    fetch(`${origin}/api/calendar/export.ics?${query}`, { headers });

  it('needs a session', async () => {
    expect((await exportIcs('from=2026-12-01&to=2026-12-07&categories=meals', {})).status).toBe(
      401,
    );
  });

  it('gives a file for a range', async () => {
    const response = await exportIcs(
      'from=2026-12-01&to=2026-12-07&categories=meals,shopping&details=title&cookAlarm=0',
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="smutje-2026-12-01-2026-12-07.ics"',
    );
    expect(await response.text()).toContain('Linsensuppe vom Abo');
  });

  it('refuses 367 days with range and allows 366', async () => {
    const tooLong = await exportIcs('from=2026-01-01&to=2027-01-02&categories=meals');
    expect(tooLong.status).toBe(400);
    expect(await tooLong.json()).toEqual({ error: 'range' });
    expect((await exportIcs('from=2026-01-01&to=2027-01-01&categories=meals')).status).toBe(200);
  });

  it('refuses bad dates and categories', async () => {
    expect((await exportIcs('from=2026-12-07&to=2026-12-01&categories=meals')).status).toBe(400);
    expect((await exportIcs('from=2026-12-01&to=2026-12-07&categories=alles')).status).toBe(400);
  });

  it('gives one item, and 404 for an unknown one', async () => {
    const one = await exportIcs(`item=meal-${ENTRY}&details=title`);
    expect(one.status).toBe(200);
    expect(one.headers.get('content-disposition')).toBe(
      `attachment; filename="smutje-meal-${ENTRY}.ics"`,
    );
    expect((await one.text()).match(/BEGIN:VEVENT/g)).toHaveLength(1);
    const unknown = await exportIcs('item=meal-00000000-0000-4000-8000-000000000099');
    expect(unknown.status).toBe(404);
  });
});

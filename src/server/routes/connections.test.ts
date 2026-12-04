// Tests the .ics import and the subscribed calendar over real HTTP with an invented calendar fetcher (no network): preview, take over, too large, admin only, set, read now, too soon, snapshot without the address (T5).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { feedResponse, icsPreviewResponse } from '../../domain/contract/connections.ts';
import { planSnapshotResponse } from '../../domain/contract/plan.ts';
import type { CalendarFetcher } from '../../domain/ports.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const SECRET = 'https://kalender.example.invalid/geheim/basic.ics';
const ics = (...titles: string[]): string =>
  `BEGIN:VCALENDAR\r\n${titles
    .map(
      (t, i) =>
        `BEGIN:VEVENT\r\nUID:${String(i)}@example.invalid\r\nSUMMARY:${t}\r\nDTSTART;VALUE=DATE:2026121${String(i)}\r\nEND:VEVENT\r\n`,
    )
    .join('')}END:VCALENDAR\r\n`;

let server: Server;
let origin: string;
let cookie: string;
let clock = Date.parse('2026-12-02T10:00:00.000Z');
const asked: string[] = [];
const calendars: CalendarFetcher = {
  fetchCalendar: (url) => {
    asked.push(url);
    return Promise.resolve({ ok: true, text: ics('Geburtstag Oma', 'Zahnarzt') });
  },
};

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
      calendars,
      clock: () => clock,
      today: () => '2026-12-02',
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

describe('.ics import over HTTP', () => {
  it('needs a session', async () => {
    const preview = await call('POST', '/api/calendar/import/preview', { text: ics('A') }, false);
    expect(preview.status).toBe(401);
  });

  it('shows a preview and takes over the picks', async () => {
    const text = ics('Geburtstag Erika', 'Zahnarzt');
    const preview = await call('POST', '/api/calendar/import/preview', { text });
    expect(preview.status).toBe(200);
    const parsed = icsPreviewResponse.parse(preview.body);
    expect(parsed.events.map((e) => [e.title, e.typeId])).toEqual([
      ['Geburtstag Erika', 'geburtstag'],
      ['Zahnarzt', 'eigener'],
    ]);
    const taken = await call('POST', '/api/calendar/import', {
      text,
      picks: [{ index: 0, typeId: 'geburtstag' }],
    });
    expect(taken).toMatchObject({ status: 201, body: { count: 1 } });
    const again = icsPreviewResponse.parse(
      (await call('POST', '/api/calendar/import/preview', { text })).body,
    );
    expect(again.events[0]?.duplicate).toBe(true);
  });

  it('refuses what is no calendar and a file over 1 MB', async () => {
    expect(await call('POST', '/api/calendar/import/preview', { text: 'Hallo' })).toEqual({
      status: 422,
      body: { error: 'not-ical' },
    });
    const big = `BEGIN:VCALENDAR\r\n${'ä'.repeat(530_000)}`;
    expect(await call('POST', '/api/calendar/import/preview', { text: big })).toEqual({
      status: 422,
      body: { error: 'too-large' },
    });
  });
});

describe('subscribed calendar over HTTP', () => {
  it('needs a session', async () => {
    expect((await call('GET', '/api/connections/feed', undefined, false)).status).toBe(401);
    expect((await call('PUT', '/api/connections/feed', { url: SECRET }, false)).status).toBe(401);
    expect((await call('POST', '/api/connections/feed/refresh', {}, false)).status).toBe(401);
  });

  it('sets, reads now, refuses too soon and keeps the address off the device', async () => {
    expect(await call('GET', '/api/connections/feed')).toEqual({
      status: 200,
      body: { feed: null },
    });
    expect((await call('POST', '/api/connections/feed/refresh', {})).status).toBe(404);
    expect((await call('PUT', '/api/connections/feed', { url: 'http://x.invalid/a' })).status).toBe(
      422,
    );
    const set = await call('PUT', '/api/connections/feed', {
      url: 'webcal://kalender.example.invalid/geheim/basic.ics',
    });
    expect(feedResponse.parse(set.body).feed).toEqual({ url: SECRET, count: 0 });
    const read = await call('POST', '/api/connections/feed/refresh', {});
    expect(read.status).toBe(200);
    expect(feedResponse.parse(read.body).feed).toMatchObject({ url: SECRET, count: 2 });
    expect(asked).toEqual([SECRET]);
    clock += 30_000;
    expect(await call('POST', '/api/connections/feed/refresh', {})).toEqual({
      status: 429,
      body: { error: 'too-soon' },
    });
    const snapshot = await call('GET', '/api/sync/plan');
    const plan = planSnapshotResponse.parse(snapshot.body);
    expect(plan.feedEvents.map((e) => e.title)).toEqual(['Geburtstag Oma', 'Zahnarzt']);
    expect(JSON.stringify(snapshot.body)).not.toContain('geheim');
    expect(await call('PUT', '/api/connections/feed', { url: null })).toEqual({
      status: 200,
      body: { feed: null },
    });
  });
});

// Tests the CalDAV connection and sync run with an invented server in memory (never the network): connect, pick or create the calendar, writes, quiet second run, change from outside, apply, discard, fallback without sync token, 412, auth, calendar gone, disconnect (T7, ADR-040, ADR-041).
import { beforeEach, describe, expect, it } from 'vitest';
import { caldavEventUrl } from '../domain/calendar/connection.ts';
import type { IcsEvent } from '../domain/calendar/ical-write.ts';
import type { RemoteEvent } from '../domain/calendar/sync.ts';
import type {
  CaldavAccess,
  CaldavApi,
  CaldavFailure,
  CaldavListing,
  CaldavResult,
  DocumentStore,
} from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import {
  caldavView,
  connectCaldav,
  getCaldav,
  pickCaldavCalendar,
  setCaldavSettings,
} from './caldav-connection.ts';
import { completeListing, fullTitles, syncCaldav } from './caldav-sync.ts';
import { applyChange } from './calendar-change-apply.ts';
import { discardChange, openChanges } from './calendar-changes.ts';
import type { CommandContext } from './context.ts';
import { forgetConnection } from './google-connection.ts';
import { createPlanEntry, listPlan } from './plan.ts';
import { createTrip } from './trips.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = '2026-12-02T10:00:00.000Z';
const TODAY = '2026-12-02';
const HOME = 'https://dav.example.test/calendars/haushalt/';
const PASSWORD = 'erfunden-app-passwort';

/** A CalDAV server in memory: files by address, a change counter as sync token, calls counted. */
class FakeCaldav implements CaldavApi {
  files = new Map<string, { event: RemoteEvent; seq: number; deleted: boolean }>();
  seq = 0;
  calls: string[] = [];
  /** `query`: the server knows no `sync-collection`. */
  mode: 'sync' | 'query' = 'sync';
  failure: CaldavFailure | undefined;
  preconditionOnce = new Set<string>();
  calendars = [{ href: `${HOME}home/`, name: 'Zuhause' }];

  private save(url: string, event: RemoteEvent, deleted = false): string {
    this.seq += 1;
    const etag = `"e${String(this.seq)}"`;
    this.files.set(url, { event: { ...event, etag }, seq: this.seq, deleted });
    return etag;
  }
  /** Someone changes an event in the calendar app. */
  outside(url: string, change: Partial<RemoteEvent>) {
    const found = this.files.get(url);
    if (found !== undefined) this.save(url, { ...found.event, ...change }, change.deleted ?? false);
  }
  private fail<T>(): CaldavResult<T> | undefined {
    return this.failure === undefined ? undefined : { ok: false, reason: this.failure };
  }
  discover(access: CaldavAccess) {
    this.calls.push('discover');
    if (access.password !== PASSWORD)
      return Promise.resolve({ ok: false as const, reason: 'auth' as const });
    return Promise.resolve({ ok: true as const, value: { home: HOME, calendars: this.calendars } });
  }
  createCalendar(_a: CaldavAccess, home: string, name: string) {
    this.calls.push('mkcalendar');
    return Promise.resolve({ ok: true as const, value: { href: `${home}smutje/`, name } });
  }
  listChanges(
    _a: CaldavAccess,
    _c: string,
    input: { syncToken: string | null; known: ReadonlyMap<string, string> },
  ): Promise<CaldavResult<CaldavListing>> {
    this.calls.push('list');
    const failed = this.fail<CaldavListing>();
    if (failed !== undefined) return Promise.resolve(failed);
    const full = this.mode === 'query' || input.syncToken === null;
    const since = full ? 0 : Number(input.syncToken);
    const files = [...this.files.entries()].filter(
      ([, f]) => f.seq > since && !(full && f.deleted),
    );
    const events = files
      .filter(([url, f]) => f.deleted || input.known.get(url) !== f.event.etag)
      .map(([, f]) =>
        f.deleted ? { ...f.event, etag: '', key: undefined, deleted: true } : f.event,
      );
    const present = full ? files.map(([url]) => url) : [];
    return Promise.resolve({
      ok: true,
      value: {
        events,
        full,
        present,
        ...(this.mode === 'sync' ? { syncToken: String(this.seq) } : {}),
      },
    });
  }
  putEvent(_a: CaldavAccess, url: string, event: IcsEvent, etag: string | null) {
    this.calls.push(etag === null ? 'put-new' : 'put');
    const failed = this.fail<{ etag: string }>();
    if (failed !== undefined) return Promise.resolve(failed);
    if (this.preconditionOnce.delete(url)) {
      return Promise.resolve({ ok: false as const, reason: 'precondition' as const });
    }
    const saved = this.save(url, {
      remoteId: url,
      etag: '',
      key: event.key,
      start: { date: event.date, ...(event.time === undefined ? {} : { time: event.time }) },
      ...(event.time === undefined ? {} : { minutes: event.minutes ?? 60 }),
      summary: event.summary,
      deleted: false,
    });
    return Promise.resolve({ ok: true as const, value: { etag: saved } });
  }
  deleteEvent(_a: CaldavAccess, url: string) {
    this.calls.push('delete');
    const found = this.files.get(url);
    if (found !== undefined) this.save(url, found.event, true);
    return Promise.resolve({ ok: true as const, value: null });
  }
}

let store: DocumentStore;
let ctx: CommandContext;
let server: FakeCaldav;
let n: number;
const run = () =>
  syncCaldav({ store, api: server, now: NOW, today: TODAY, newId: () => ID((n += 1)) });
const connect = (password = PASSWORD) =>
  connectCaldav(store, ctx, server, {
    url: 'https://dav.example.test/',
    username: 'haushalt',
    password,
    allowPrivateHost: false,
  });

beforeEach(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  n = 100;
  ctx = { by: ID(900), now: NOW, newId: () => ID((n += 1)) };
  server = new FakeCaldav();
  createPlanEntry(store, ctx, {
    date: '2026-12-03',
    mealId: 'abend',
    text: 'Linsensuppe',
    persons: 2,
    time: '18:00',
    minutes: 45,
  });
  createPlanEntry(store, ctx, {
    date: '2026-12-04',
    mealId: 'abend',
    text: 'Pizza',
    persons: 2,
    time: '18:30',
    minutes: 30,
  });
  createTrip(store, ctx, { date: '2026-12-05', time: '10:00', minutes: 60, repeatWeekly: false });
  await connect();
  await pickCaldavCalendar(store, ctx, server, { create: true });
  // Without special days: holidays would come along.
  setCaldavSettings(store, ctx, {
    options: { categories: ['meals', 'shopping'], details: 'title', cookAlarm: false },
  });
});

const mealUrl = (text: string): string =>
  caldavEventUrl(
    `${HOME}smutje/`,
    `meal-${listPlan(store, { from: TODAY }).entries.find((e) => e.entry.text === text)?.entry.id ?? ''}`,
  );

describe('CalDAV connection', () => {
  it('checks the password with discover; the view never carries it', async () => {
    expect(await connect('falsch')).toEqual({ ok: false, reason: 'connect', error: 'auth' });
    const view = caldavView(store);
    expect(view).toMatchObject({
      configured: true,
      connected: true,
      enabled: true,
      calendarName: 'Smutje',
      usernameHint: 'hau…',
    });
    expect(JSON.stringify(view)).not.toContain(PASSWORD);
  });

  it('http only with the home network switch', async () => {
    const result = await connectCaldav(store, ctx, server, {
      url: 'http://nas.local/dav',
      username: 'haushalt',
      allowPrivateHost: false,
    });
    expect(result).toEqual({ ok: false, reason: 'connect', error: 'private' });
  });

  it('picks only a found calendar below the calendar home', async () => {
    expect(
      await pickCaldavCalendar(store, ctx, server, { href: 'https://evil.example.test/x/' }),
    ).toEqual({ ok: false, reason: 'invalid' });
    expect((await pickCaldavCalendar(store, ctx, server, { href: `${HOME}home/` })).ok).toBe(true);
    expect(getCaldav(store)?.conn.calendarHref).toBe(`${HOME}home/`);
  });

  it('disconnect forgets password, records and waiting changes', async () => {
    await run();
    expect(forgetConnection(store, ctx, 'caldav').ok).toBe(true);
    expect(getCaldav(store)).toBeUndefined();
    expect(store.get('calendar-sync', 'caldav')).toBeUndefined();
  });
});

describe('syncCaldav', () => {
  it('writes three files, and the second run writes nothing', async () => {
    expect(await run()).toMatchObject({ ran: true, created: 3, updated: 0, removed: 0 });
    expect(server.files.has(mealUrl('Pizza'))).toBe(true);
    server.calls = [];
    expect(await run()).toMatchObject({ ran: true, created: 0, updated: 0, changes: 0 });
    expect(server.calls).toEqual(['list']);
  });

  it('a move outside becomes a change; apply moves the entry', async () => {
    await run();
    server.outside(mealUrl('Linsensuppe'), { start: { date: '2026-12-06', time: '19:00' } });
    expect(await run()).toMatchObject({ changes: 1, updated: 0 });
    const [waiting] = openChanges(store, 'caldav');
    expect(waiting?.change.change.kind).toBe('move');
    expect(applyChange(store, ctx, waiting?.change.id ?? '').ok).toBe(true);
    const entry = listPlan(store, { from: TODAY }).entries.find(
      (e) => e.entry.text === 'Linsensuppe',
    );
    expect([entry?.entry.date, entry?.entry.time]).toEqual(['2026-12-06', '19:00']);
  });

  it('discard: the next run writes Smutje’s state back', async () => {
    await run();
    server.outside(mealUrl('Pizza'), { summary: 'Abend: Döner' });
    await run();
    const [waiting] = openChanges(store, 'caldav');
    expect(waiting?.change.change.kind).toBe('rename');
    expect(discardChange(store, ctx, waiting?.change.id ?? '').ok).toBe(true);
    expect(await run()).toMatchObject({ updated: 1 });
    expect(server.files.get(mealUrl('Pizza'))?.event.summary).toBe('Abend: Pizza');
  });

  it('without sync-collection a missing file counts as deleted outside', async () => {
    server.mode = 'query';
    await run();
    server.files.delete(mealUrl('Pizza'));
    expect(await run()).toMatchObject({ changes: 1 });
    expect(openChanges(store, 'caldav')[0]?.change.change.kind).toBe('delete');
    server.calls = [];
    expect(await run()).toMatchObject({ changes: 0, created: 0 });
  });

  it('a 412 skips the event; the next run writes it', async () => {
    server.preconditionOnce.add(mealUrl('Pizza'));
    expect(await run()).toMatchObject({ created: 2 });
    expect(getCaldav(store)?.conn.lastError).toBeUndefined();
    expect(await run()).toMatchObject({ created: 1 });
  });

  it('a wrong password stops with auth and rests until a new one', async () => {
    server.failure = 'auth';
    expect(await run()).toMatchObject({ ran: true, error: 'auth' });
    server.calls = [];
    expect(await run()).toEqual({ ran: false, why: 'off' });
    expect(server.calls).toEqual([]);
    server.failure = undefined;
    await connect();
    expect(getCaldav(store)?.conn.lastError).toBeUndefined();
  });

  it('a calendar gone on the server drops it and its records', async () => {
    await run();
    server.failure = 'not-found';
    expect(await run()).toMatchObject({ error: 'calendar-gone' });
    expect(getCaldav(store)?.conn.calendarHref).toBeUndefined();
    expect(store.get('calendar-sync', 'caldav')).toBeUndefined();
    expect(caldavView(store).connected).toBe(false);
  });
});

describe('listing helpers', () => {
  const record = {
    key: 'meal-1',
    remoteId: 'u1',
    etag: '"a"',
    date: '2026-12-03',
    summary: `Abendessen: ${'Sehr langer Titel '.repeat(6)}`.trim(),
    hash: 'h',
  };
  it('a title cut at 80 characters counts as the one Smutje wrote', () => {
    const cut = `${Array.from(record.summary).slice(0, 79).join('')}…`;
    const remote: RemoteEvent = {
      remoteId: 'u1',
      etag: '"b"',
      start: { date: '2026-12-03' },
      summary: cut,
      deleted: false,
    };
    expect(fullTitles([remote], [record])[0]?.summary).toBe(record.summary);
  });

  it('a full listing marks missing files deleted and leaves foreign ones outside the window out', () => {
    const foreign: RemoteEvent = {
      remoteId: 'u9',
      etag: '"x"',
      start: { date: '2020-01-01' },
      summary: 'Alt',
      deleted: false,
    };
    const events = completeListing({
      events: [foreign],
      present: [],
      records: [record, { ...record, key: 'meal-0', remoteId: 'u0', date: '2026-10-01' }],
      from: '2026-11-04',
      to: '2027-12-02',
    });
    expect(events).toEqual([
      {
        remoteId: 'u1',
        etag: '',
        key: 'meal-1',
        start: { date: '2026-12-03' },
        summary: '',
        deleted: true,
      },
    ]);
  });
});

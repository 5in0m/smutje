// Tests the Google sync run with an invented Google in memory (never the network): calendar, writes, quiet second run, change from outside, apply, discard, changed meanwhile, undo, refresh, reauth (T6, ADR-040).
import { beforeEach, describe, expect, it } from 'vitest';
import type { IcsEvent } from '../domain/calendar/ical-write.ts';
import type { RemoteEvent } from '../domain/calendar/sync.ts';
import type { DocumentStore, GoogleApi, GoogleResult } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { applyChange } from './calendar-change-apply.ts';
import { discardChange, openChanges } from './calendar-changes.ts';
import { syncGoogle } from './calendar-sync.ts';
import type { CommandContext } from './context.ts';
import {
  getGoogle,
  setGoogleClient,
  setGoogleSettings,
  storeGoogleTokens,
} from './google-connection.ts';
import { createPlanEntry, listPlan, updatePlanEntry } from './plan.ts';
import { createTrip } from './trips.ts';
import { undoTx } from './undo.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOW = '2026-12-02T10:00:00.000Z';
const TODAY = '2026-12-02';

/** Google in memory: events by id, a change counter as sync token, calls counted. */
class FakeGoogle implements GoogleApi {
  events = new Map<string, { event: RemoteEvent; seq: number }>();
  seq = 0;
  calls: string[] = [];
  refreshAnswer: GoogleResult<{ accessToken: string; expiresAt: string }> = {
    ok: true,
    value: { accessToken: 'zugang-neu', expiresAt: '2026-12-02T11:00:00.000Z' },
  };
  calendars = 0;
  private store(event: RemoteEvent) {
    this.seq += 1;
    this.events.set(event.remoteId, {
      event: { ...event, etag: `e${String(this.seq)}` },
      seq: this.seq,
    });
    return `e${String(this.seq)}`;
  }
  /** Someone changes an event in the calendar app. */
  outside(remoteId: string, change: Partial<RemoteEvent>) {
    const found = this.events.get(remoteId);
    if (found !== undefined) this.store({ ...found.event, ...change });
  }
  exchangeCode() {
    return Promise.reject(new Error('not used'));
  }
  refresh() {
    this.calls.push('refresh');
    return Promise.resolve(this.refreshAnswer);
  }
  revoke() {
    return Promise.resolve(true);
  }
  createCalendar() {
    this.calls.push('createCalendar');
    this.calendars += 1;
    return Promise.resolve({ ok: true as const, value: { id: `cal-${String(this.calendars)}` } });
  }
  listEvents(
    _t: string,
    _c: string,
    input: { syncToken: string } | { timeMin: string; timeMax: string },
  ) {
    this.calls.push('list');
    const since = 'syncToken' in input ? Number(input.syncToken) : 0;
    const events = [...this.events.values()].filter((e) => e.seq > since).map((e) => e.event);
    return Promise.resolve({
      ok: true as const,
      value: { events, nextSyncToken: String(this.seq) },
    });
  }
  insertEvent(_t: string, _c: string, event: IcsEvent) {
    this.calls.push('insert');
    const remoteId = `r-${event.key}`;
    const etag = this.store(this.shape(remoteId, event));
    return Promise.resolve({ ok: true as const, value: { remoteId, etag } });
  }
  patchEvent(_t: string, _c: string, remoteId: string, event: IcsEvent) {
    this.calls.push('patch');
    const etag = this.store(this.shape(remoteId, event));
    return Promise.resolve({ ok: true as const, value: { etag } });
  }
  deleteEvent(_t: string, _c: string, remoteId: string) {
    this.calls.push('delete');
    const found = this.events.get(remoteId);
    if (found !== undefined) this.store({ ...found.event, deleted: true });
    return Promise.resolve({ ok: true as const, value: null });
  }
  // Google Tasks has its own test (tasks-sync.test.ts).
  ensureTaskList() {
    return Promise.reject(new Error('not used'));
  }
  listTasks() {
    return Promise.reject(new Error('not used'));
  }
  insertTask() {
    return Promise.reject(new Error('not used'));
  }
  completeTask() {
    return Promise.reject(new Error('not used'));
  }
  deleteTask() {
    return Promise.reject(new Error('not used'));
  }
  private shape(remoteId: string, event: IcsEvent): RemoteEvent {
    return {
      remoteId,
      etag: '',
      key: event.key,
      start: { date: event.date, ...(event.time === undefined ? {} : { time: event.time }) },
      ...(event.time === undefined ? {} : { minutes: event.minutes ?? 60 }),
      summary: event.summary,
      deleted: false,
    };
  }
}

let store: DocumentStore;
let ctx: CommandContext;
let google: FakeGoogle;
let n: number;
const run = () =>
  syncGoogle({ store, api: google, now: NOW, today: TODAY, newId: () => ID((n += 1)) });

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  n = 100;
  ctx = { by: ID(900), now: NOW, newId: () => ID((n += 1)) };
  google = new FakeGoogle();
  setGoogleClient(store, ctx, {
    clientId: 'erfunden-client-id',
    clientSecret: 'erfunden-geheimnis',
  });
  storeGoogleTokens(store, ctx, {
    accessToken: 'zugang',
    expiresAt: '2026-12-02T10:30:00.000Z',
    refreshToken: 'erneuern',
  });
  // Without special days: holidays would come along.
  setGoogleSettings(store, ctx, {
    options: { categories: ['meals', 'shopping'], details: 'title', cookAlarm: false },
  });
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
});

const mealId = (text: string): string =>
  listPlan(store, { from: TODAY }).entries.find((e) => e.entry.text === text)?.entry.id ?? '';

describe('syncGoogle', () => {
  it('creates the calendar, writes three events, and the second run writes nothing', async () => {
    expect(await run()).toMatchObject({ ran: true, created: 3, updated: 0, removed: 0 });
    expect(google.calls.filter((c) => c === 'createCalendar')).toHaveLength(1);
    expect(getGoogle(store)?.conn.calendarId).toBe('cal-1');
    google.calls = [];
    expect(await run()).toMatchObject({
      ran: true,
      created: 0,
      updated: 0,
      removed: 0,
      changes: 0,
    });
    expect(google.calls).toEqual(['list']);
  });

  it('a move outside becomes a change; apply moves the entry; undo takes it back', async () => {
    await run();
    google.outside(`r-meal-${mealId('Linsensuppe')}`, {
      start: { date: '2026-12-06', time: '19:00' },
    });
    expect(await run()).toMatchObject({ changes: 1, updated: 0 });
    const [waiting] = openChanges(store, 'google');
    expect(waiting?.change.change.kind).toBe('move');
    const applied = applyChange(store, ctx, waiting?.change.id ?? '');
    expect(applied.ok).toBe(true);
    const entry = listPlan(store, { from: TODAY }).entries.find(
      (e) => e.entry.text === 'Linsensuppe',
    )?.entry;
    expect([entry?.date, entry?.time]).toEqual(['2026-12-06', '19:00']);
    expect(openChanges(store, 'google')).toEqual([]);
    if (applied.ok) expect(undoTx(store, ctx, applied.value.tx).ok).toBe(true);
    expect(
      listPlan(store, { from: TODAY }).entries.find((e) => e.entry.text === 'Linsensuppe')?.entry
        .date,
    ).toBe('2026-12-03');
    expect(openChanges(store, 'google')).toHaveLength(1);
  });

  it('discard: the next run writes Smutje’s state back', async () => {
    await run();
    const remoteId = `r-meal-${mealId('Pizza')}`;
    google.outside(remoteId, { summary: 'Abend: Döner' });
    await run();
    const [waiting] = openChanges(store, 'google');
    expect(waiting?.change.change.kind).toBe('rename');
    expect(discardChange(store, ctx, waiting?.change.id ?? '').ok).toBe(true);
    expect(await run()).toMatchObject({ updated: 1 });
    expect(google.events.get(remoteId)?.event.summary).toBe('Abend: Pizza');
  });

  it('changed meanwhile in Smutje: only discard', async () => {
    await run();
    const id = mealId('Pizza');
    google.outside(`r-meal-${id}`, { start: { date: '2026-12-07', time: '18:30' } });
    await run();
    const stored = listPlan(store, { from: TODAY }).entries.find((e) => e.entry.id === id);
    updatePlanEntry(store, ctx, id, stored?.version ?? 0, {
      ...stored?.entry,
      text: 'Pizza mit Salat',
    });
    const [waiting] = openChanges(store, 'google');
    expect(applyChange(store, ctx, waiting?.change.id ?? '')).toEqual({
      ok: false,
      reason: 'changed-meanwhile',
    });
  });

  it('a deletion outside of a trip skips that date when applied', async () => {
    await run();
    google.outside('r-trip-' + listTripKey(), { deleted: true });
    await run();
    const [waiting] = openChanges(store, 'google');
    expect(waiting?.change.change.kind).toBe('delete');
    expect(applyChange(store, ctx, waiting?.change.id ?? '').ok).toBe(true);
    google.calls = [];
    await run();
    expect(google.calls).not.toContain('insert');
  });

  it('refreshes once on an ending access; invalid_grant stops with reauth and rests', async () => {
    await run();
    expect(google.calls[0]).toBe('createCalendar');
    expect(google.calls).not.toContain('refresh');
    const late = syncGoogle({
      store,
      api: google,
      now: '2026-12-02T10:29:30.000Z',
      today: TODAY,
      newId: () => ID((n += 1)),
    });
    await late;
    expect(google.calls).toContain('refresh');
    expect(getGoogle(store)?.conn.accessToken).toBe('zugang-neu');
    google.refreshAnswer = { ok: false, reason: 'reauth' };
    await syncGoogle({
      store,
      api: google,
      now: '2026-12-02T12:00:00.000Z',
      today: TODAY,
      newId: () => ID((n += 1)),
    });
    expect(getGoogle(store)?.conn.lastError).toBe('reauth');
    expect(getGoogle(store)?.conn.enabled).toBe(true);
    expect(await run()).toEqual({ ran: false, why: 'off' });
  });

  it('does nothing while off', async () => {
    setGoogleSettings(store, ctx, { enabled: false });
    expect(await run()).toEqual({ ran: false, why: 'off' });
    expect(google.calls).toEqual([]);
  });
});

function listTripKey(): string {
  const doc = store.list('shopping-trip')[0];
  return `${doc?.id ?? ''}-2026-12-05`;
}

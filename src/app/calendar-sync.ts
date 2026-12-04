// One run of the Google sync: access (refresh once), own calendar „Smutje“, changes from Google, plan, writes, records and waiting changes; scheduler and the button „Jetzt abgleichen“ (T6, P13, ADR-040).
import {
  calendarSyncSchema,
  GOOGLE_ID,
  MAX_SEEN_FOREIGN,
  type CalendarSync,
  type ConnectionError,
  type ConnectionId,
  type GoogleConnection,
} from '../domain/calendar/connection.ts';
import { zonedMs, type IcsEvent } from '../domain/calendar/ical-write.ts';
import { CALENDAR_WINDOW } from '../domain/calendar/options.ts';
import { planSync, recordOf, type RemoteEvent, type SyncRecord } from '../domain/calendar/sync.ts';
import { calendarTexts } from '../domain/calendar/texts.ts';
import { addDays } from '../domain/model/week.ts';
import type { DocumentStore, GoogleApi, GoogleFailure, GoogleResult } from '../domain/ports.ts';
import { calendarEvents, feedRange } from './calendar.ts';
import { openChanges, recordChanges } from './calendar-changes.ts';
import { getGoogle } from './google-connection.ts';
import { getSettings } from './settings.ts';

export interface SyncDeps {
  store: DocumentStore;
  api: GoogleApi;
  now: string;
  today: string;
  newId: () => string;
}

export type SyncOutcome =
  | { ran: false; why: 'off' }
  | {
      ran: true;
      error?: ConnectionError;
      created: number;
      updated: number;
      removed: number;
      changes: number;
    };

/** Access is refreshed when it ends within this time. */
const REFRESH_AHEAD_MS = 60_000;

const errorOf = (reason: GoogleFailure): ConnectionError =>
  reason === 'reauth' ? 'reauth' : reason === 'quota' ? 'quota' : 'network';

/** Records, foreign events seen and sync token of a connection (Google, CalDAV). */
export function readSync(
  store: DocumentStore,
  id: ConnectionId = GOOGLE_ID,
): { sync: CalendarSync; version: number | null } {
  const doc = store.get('calendar-sync', id);
  const parsed = calendarSyncSchema.safeParse(doc?.data);
  return parsed.success && doc !== undefined
    ? { sync: parsed.data, version: doc.version }
    : { sync: { records: [], seenForeign: [] }, version: doc?.version ?? null };
}

/** Calls Google with the access token; a 401 refreshes once and tries again. */
export function accessor(deps: SyncDeps, conn: GoogleConnection) {
  const state = { conn, refreshed: false };
  const refresh = async (): Promise<GoogleFailure | undefined> => {
    if (state.conn.refreshToken === undefined) return 'reauth';
    const tokens = await deps.api.refresh(state.conn, state.conn.refreshToken);
    if (!tokens.ok) return tokens.reason;
    state.refreshed = true;
    state.conn = {
      ...state.conn,
      accessToken: tokens.value.accessToken,
      accessExpiresAt: tokens.value.expiresAt,
      ...(tokens.value.refreshToken === undefined
        ? {}
        : { refreshToken: tokens.value.refreshToken }),
    };
    return undefined;
  };
  const call = async <T>(
    fn: (token: string) => Promise<GoogleResult<T>>,
  ): Promise<GoogleResult<T>> => {
    const ends = Date.parse(state.conn.accessExpiresAt ?? '');
    if (state.conn.accessToken === undefined || !(ends - Date.parse(deps.now) > REFRESH_AHEAD_MS)) {
      const failed = await refresh();
      if (failed !== undefined) return { ok: false, reason: failed };
    }
    const first = await fn(state.conn.accessToken ?? '');
    if (first.ok || first.reason !== 'unauthorized' || state.refreshed) return first;
    const failed = await refresh();
    return failed === undefined ? fn(state.conn.accessToken ?? '') : { ok: false, reason: failed };
  };
  return { state, call };
}

/** Saves the state of the connection on top of its newest version (the page may have changed options meanwhile). */
function saveConnection(
  store: DocumentStore,
  deps: SyncDeps,
  from: GoogleConnection,
  error: ConnectionError | undefined,
): void {
  const latest = getGoogle(store);
  if (latest === undefined) return; // disconnected meanwhile
  const next: GoogleConnection = { ...latest.conn, lastSyncAt: deps.now };
  delete next.lastError;
  if (error !== undefined) next.lastError = error;
  for (const field of ['accessToken', 'accessExpiresAt', 'refreshToken', 'calendarId'] as const) {
    const value = from[field];
    if (value !== undefined) next[field] = value;
  }
  store.write({ command: 'calendar-sync.update', by: latest.conn.setBy, at: deps.now }, [
    { type: 'put', kind: 'connection', id: GOOGLE_ID, expectedVersion: latest.version, data: next },
  ]);
}

/** Saves (or with null deletes) the sync state of a connection; scheduler command, not undoable. */
export function saveSync(
  store: DocumentStore,
  deps: { now: string },
  by: string,
  sync: CalendarSync | null,
  id: ConnectionId = GOOGLE_ID,
): void {
  const current = store.get('calendar-sync', id);
  const ops =
    sync === null
      ? current === undefined
        ? []
        : [
            {
              type: 'delete' as const,
              kind: 'calendar-sync' as const,
              id,
              expectedVersion: current.version,
            },
          ]
      : [
          {
            type: 'put' as const,
            kind: 'calendar-sync' as const,
            id,
            expectedVersion: current?.version ?? null,
            data: sync,
          },
        ];
  if (ops.length > 0) store.write({ command: 'calendar-sync.update', by, at: deps.now }, ops);
}

/** One run; does nothing while off, without access or after `reauth`. */
export async function syncGoogle(deps: SyncDeps): Promise<SyncOutcome> {
  const { store } = deps;
  const found = getGoogle(store)?.conn;
  if (
    found === undefined ||
    !found.enabled ||
    found.refreshToken === undefined ||
    found.lastError === 'reauth'
  ) {
    return { ran: false, why: 'off' };
  }
  const { state, call } = accessor(deps, found);
  const timeZone = getSettings(store).timeZone;
  const range = feedRange(deps.today, CALENDAR_WINDOW);
  const occasionTo = addDays(deps.today, CALENDAR_WINDOW.occasionDays);
  const stop = (
    reason: GoogleFailure,
    counts = { created: 0, updated: 0, removed: 0, changes: 0 },
  ): SyncOutcome => {
    const error = errorOf(reason);
    saveConnection(store, deps, state.conn, error);
    return { ran: true, error, ...counts };
  };

  let { sync } = readSync(store);
  let notice: ConnectionError | undefined;
  const newCalendar = async (): Promise<GoogleFailure | undefined> => {
    const made = await call((token) =>
      deps.api.createCalendar(token, { summary: calendarTexts.calendarName, timeZone }),
    );
    if (!made.ok) return made.reason;
    state.conn = { ...state.conn, calendarId: made.value.id };
    // Records of the old calendar are useless; dropped at once, in case the run stops later.
    sync = { records: [], seenForeign: [] };
    saveSync(store, deps, state.conn.setBy, null);
    saveConnection(store, deps, state.conn, undefined);
    return undefined;
  };
  if (state.conn.calendarId === undefined) {
    const failed = await newCalendar();
    if (failed !== undefined) return stop(failed);
  }

  const fullWindow = {
    timeMin: new Date(zonedMs(range.from, '00:00', timeZone)).toISOString(),
    timeMax: new Date(zonedMs(addDays(occasionTo, 1), '00:00', timeZone)).toISOString(),
  };
  const list = (token: string) =>
    deps.api.listEvents(
      token,
      state.conn.calendarId ?? '',
      sync.syncToken === undefined ? fullWindow : { syncToken: sync.syncToken },
      timeZone,
    );
  let listed = await call(list);
  if (!listed.ok && listed.reason === 'gone') {
    delete sync.syncToken;
    listed = await call(list);
  }
  if (!listed.ok && listed.reason === 'not-found') {
    // The calendar was deleted at Google: a new one, everything written anew.
    const failed = await newCalendar();
    if (failed !== undefined) return stop(failed);
    notice = 'calendar-gone';
    listed = await call(list);
  }
  if (!listed.ok) return stop(listed.reason);
  const remote: RemoteEvent[] = listed.value.events;

  const local = calendarEvents(store, { ...range, occasionTo, options: state.conn.options });
  const pending = new Set(openChanges(store, 'google').map((c) => c.change.change.key));
  const plan = planSync({
    local,
    remote,
    records: sync.records,
    pending,
    seenForeign: new Set(sync.seenForeign),
    windowStart: range.from,
  });
  const recorded = recordChanges(
    store,
    { by: state.conn.setBy, now: deps.now, newId: deps.newId },
    'google',
    plan.changes,
  );
  if (recorded.ok && recorded.value.full) notice = 'too-many-changes';

  const records = new Map<string, SyncRecord>(sync.records.map((r) => [r.key, r]));
  for (const r of plan.touch) records.set(r.key, r);
  for (const key of plan.dropRecords) records.delete(key);
  const counts = {
    created: 0,
    updated: 0,
    removed: 0,
    changes: recorded.ok ? recorded.value.recorded : 0,
  };
  const calendarId = state.conn.calendarId ?? '';
  let failure: GoogleFailure | undefined;
  const write = async (event: IcsEvent, remoteId: string | undefined): Promise<void> => {
    if (remoteId !== undefined) {
      const patched = await call((token) =>
        deps.api.patchEvent(token, calendarId, remoteId, event, timeZone),
      );
      if (patched.ok) {
        records.set(event.key, recordOf(event, remoteId, patched.value.etag));
        counts.updated += 1;
        return;
      }
      if (patched.reason !== 'not-found') {
        failure = patched.reason;
        return;
      }
    }
    const inserted = await call((token) =>
      deps.api.insertEvent(token, calendarId, event, timeZone),
    );
    if (!inserted.ok) failure = inserted.reason;
    else {
      records.set(event.key, recordOf(event, inserted.value.remoteId, inserted.value.etag));
      counts.created += 1;
    }
  };
  for (const event of plan.create) if (failure === undefined) await write(event, undefined);
  for (const { remoteId, event } of plan.update)
    if (failure === undefined) await write(event, remoteId);
  const keyOf = new Map([...records.values()].map((r) => [r.remoteId, r.key]));
  for (const remoteId of plan.remove) {
    if (failure !== undefined) break;
    const removed = await call((token) => deps.api.deleteEvent(token, calendarId, remoteId));
    if (!removed.ok) failure = removed.reason;
    else {
      const key = keyOf.get(remoteId);
      if (key !== undefined) records.delete(key);
      counts.removed += 1;
    }
  }

  const seen = [...sync.seenForeign, ...plan.seen].slice(-MAX_SEEN_FOREIGN);
  // After a failure the sync token stays, so the next run reads the same changes again.
  const next: CalendarSync = {
    records: [...records.values()],
    seenForeign: seen,
    ...(failure === undefined
      ? { syncToken: listed.value.nextSyncToken }
      : sync.syncToken === undefined
        ? {}
        : { syncToken: sync.syncToken }),
  };
  saveSync(store, deps, state.conn.setBy, next);
  if (failure !== undefined) return stop(failure, counts);
  saveConnection(store, deps, state.conn, notice);
  return { ran: true, ...(notice === undefined ? {} : { error: notice }), ...counts };
}

// One run of the CalDAV sync with the same `planSync` as Google: changes from the chosen calendar, plan, one file per event, records and waiting changes; scheduler and the button „Jetzt abgleichen“ (T7, P13, ADR-040, ADR-041).
import {
  CALDAV_ID,
  caldavEventUrl,
  MAX_SEEN_FOREIGN,
  type CaldavConnection,
  type CaldavError,
  type CalendarSync,
} from '../domain/calendar/connection.ts';
import { shortTitle } from '../domain/calendar/ical-read.ts';
import { escapeText, zonedMs, type IcsEvent } from '../domain/calendar/ical-write.ts';
import { CALENDAR_WINDOW } from '../domain/calendar/options.ts';
import { planSync, recordOf, type RemoteEvent, type SyncRecord } from '../domain/calendar/sync.ts';
import { addDays } from '../domain/model/week.ts';
import type { CaldavApi, CaldavFailure, DocumentStore } from '../domain/ports.ts';
import { accessOf, getCaldav } from './caldav-connection.ts';
import { calendarEvents, feedRange } from './calendar.ts';
import { openChanges, recordChanges } from './calendar-changes.ts';
import { readSync, saveSync, type SyncOutcome } from './calendar-sync.ts';
import { getSettings } from './settings.ts';

export interface CaldavSyncDeps {
  store: DocumentStore;
  api: CaldavApi;
  now: string;
  today: string;
  newId: () => string;
}
export type CaldavSyncOutcome =
  | { ran: false; why: 'off' }
  | (Omit<Extract<SyncOutcome, { ran: true }>, 'error'> & { ran: true; error?: CaldavError });

const errorOf = (reason: CaldavFailure): CaldavError =>
  reason === 'auth' ? 'auth' : reason === 'bad-response' ? 'bad-response' : 'network';

/** Saves state and error on top of the newest version of the connection. */
function saveConnection(
  store: DocumentStore,
  now: string,
  error: CaldavError | undefined,
  dropCalendar = false,
): void {
  const latest = getCaldav(store);
  if (latest === undefined) return; // disconnected meanwhile
  const next: CaldavConnection = { ...latest.conn, lastSyncAt: now };
  delete next.lastError;
  if (error !== undefined) next.lastError = error;
  if (dropCalendar) {
    delete next.calendarHref;
    delete next.calendarName;
  }
  store.write({ command: 'calendar-sync.update', by: latest.conn.setBy, at: now }, [
    { type: 'put', kind: 'connection', id: CALDAV_ID, expectedVersion: latest.version, data: next },
  ]);
}

/**
 * Titles are read with at most 80 characters (ARCHITECTURE.md §11); a cut title that matches what
 * Smutje wrote counts as unchanged, else every longer title would look renamed.
 */
export function fullTitles(
  remote: readonly RemoteEvent[],
  records: readonly SyncRecord[],
): RemoteEvent[] {
  const byKey = new Map(records.map((r) => [r.key, r]));
  const byRemote = new Map(records.map((r) => [r.remoteId, r]));
  return remote.map((event) => {
    const record =
      (event.key === undefined ? undefined : byKey.get(event.key)) ?? byRemote.get(event.remoteId);
    if (record === undefined || event.deleted || record.summary === event.summary) return event;
    return shortTitle(escapeText(record.summary)) === event.summary
      ? { ...event, summary: record.summary }
      : event;
  });
}

/**
 * After a full listing every record whose file is gone counts as deleted outside (within the
 * window); foreign events outside the window are left out, as Google lists only the window.
 */
export function completeListing(input: {
  events: readonly RemoteEvent[];
  present: readonly string[];
  records: readonly SyncRecord[];
  from: string;
  to: string;
}): RemoteEvent[] {
  const known = new Set(input.records.map((r) => r.remoteId));
  const present = new Set([...input.present, ...input.events.map((e) => e.remoteId)]);
  const events = input.events.filter(
    (e) =>
      e.deleted ||
      e.key !== undefined ||
      known.has(e.remoteId) ||
      (e.start.date >= input.from && e.start.date <= input.to),
  );
  for (const record of input.records) {
    if (present.has(record.remoteId) || record.date < input.from) continue;
    events.push({
      remoteId: record.remoteId,
      etag: '',
      key: record.key,
      start: { date: record.date },
      summary: '',
      deleted: true,
    });
  }
  return events;
}

/** One run; does nothing while off, without a calendar or after `auth` (a wrong password is not tried hourly). */
export async function syncCaldav(deps: CaldavSyncDeps): Promise<CaldavSyncOutcome> {
  const { store } = deps;
  const conn = getCaldav(store)?.conn;
  const calendar = conn?.calendarHref;
  if (conn === undefined || !conn.enabled || calendar === undefined || conn.lastError === 'auth') {
    return { ran: false, why: 'off' };
  }
  const access = accessOf(conn);
  const timeZone = getSettings(store).timeZone;
  const range = feedRange(deps.today, CALENDAR_WINDOW);
  const occasionTo = addDays(deps.today, CALENDAR_WINDOW.occasionDays);
  const counts = { created: 0, updated: 0, removed: 0, changes: 0 };
  const stop = (error: CaldavError): CaldavSyncOutcome => {
    saveConnection(store, deps.now, error);
    return { ran: true, error, ...counts };
  };

  const { sync } = readSync(store, CALDAV_ID);
  const listed = await deps.api.listChanges(
    access,
    calendar,
    {
      syncToken: sync.syncToken ?? null,
      known: new Map(sync.records.map((r) => [r.remoteId, r.etag])),
      timeMin: new Date(zonedMs(range.from, '00:00', timeZone)).toISOString(),
      timeMax: new Date(zonedMs(addDays(occasionTo, 1), '00:00', timeZone)).toISOString(),
    },
    timeZone,
  );
  if (!listed.ok && listed.reason === 'not-found') {
    // The calendar is gone on the server: records go, the household picks a calendar again.
    saveSync(store, deps, conn.setBy, null, CALDAV_ID);
    saveConnection(store, deps.now, 'calendar-gone', true);
    return { ran: true, error: 'calendar-gone', ...counts };
  }
  if (!listed.ok) return stop(errorOf(listed.reason));
  const listing = listed.value;
  const remote = fullTitles(
    listing.full
      ? completeListing({ ...listing, records: sync.records, from: range.from, to: occasionTo })
      : listing.events,
    sync.records,
  );

  const local = calendarEvents(store, { ...range, occasionTo, options: conn.options });
  const pending = new Set(openChanges(store, 'caldav').map((c) => c.change.change.key));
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
    { by: conn.setBy, now: deps.now, newId: deps.newId },
    'caldav',
    plan.changes,
  );
  let notice: CaldavError | undefined;
  if (recorded.ok && recorded.value.full) notice = 'too-many-changes';
  if (recorded.ok) counts.changes = recorded.value.recorded;

  const records = new Map<string, SyncRecord>(sync.records.map((r) => [r.key, r]));
  for (const r of plan.touch) records.set(r.key, r);
  for (const key of plan.dropRecords) records.delete(key);
  const opts = { timeZone, stamp: deps.now };
  let failure: CaldavFailure | undefined;
  // 412: changed meanwhile on the server; the next listing brings it, nothing is overwritten.
  const write = async (event: IcsEvent, url: string, etag: string | null): Promise<void> => {
    const put = await deps.api.putEvent(access, url, event, etag, opts);
    if (put.ok) {
      records.set(event.key, recordOf(event, url, put.value.etag));
      if (etag === null) counts.created += 1;
      else counts.updated += 1;
    } else if (put.reason !== 'precondition') failure = put.reason;
  };
  for (const event of plan.create) {
    if (failure === undefined) await write(event, caldavEventUrl(calendar, event.key), null);
  }
  const etagOf = new Map([...records.values()].map((r) => [r.remoteId, r.etag]));
  for (const { remoteId, event } of plan.update) {
    if (failure === undefined) await write(event, remoteId, etagOf.get(remoteId) ?? '');
  }
  const keyOf = new Map([...records.values()].map((r) => [r.remoteId, r.key]));
  for (const remoteId of plan.remove) {
    if (failure !== undefined) break;
    const removed = await deps.api.deleteEvent(access, remoteId, etagOf.get(remoteId) ?? '');
    if (removed.ok) {
      const key = keyOf.get(remoteId);
      if (key !== undefined) records.delete(key);
      counts.removed += 1;
    } else if (removed.reason !== 'precondition') failure = removed.reason;
  }

  // After a failure the old token stays, so the next run reads the same changes again.
  const token = failure === undefined ? listing.syncToken : sync.syncToken;
  const next: CalendarSync = {
    records: [...records.values()],
    seenForeign: [...sync.seenForeign, ...plan.seen].slice(-MAX_SEEN_FOREIGN),
    ...(token === undefined ? {} : { syncToken: token }),
  };
  saveSync(store, deps, conn.setBy, next, CALDAV_ID);
  if (failure !== undefined) return stop(errorOf(failure));
  saveConnection(store, deps.now, notice);
  return { ran: true, ...(notice === undefined ? {} : { error: notice }), ...counts };
}

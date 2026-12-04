// Two-way sync of the own calendar „Smutje“ with a foreign service: what to write there and which changes from there wait for a tap; pure, Smutje wins after a discard (T6, P13, ADR-040).
import { fnv1a } from './feed.ts';
import type { IcsEvent } from './ical-write.ts';

export interface RemoteEvent {
  remoteId: string;
  etag: string;
  key?: string | undefined;
  start: { date: string; time?: string | undefined };
  minutes?: number | undefined;
  summary: string;
  deleted: boolean;
}
export interface SyncRecord {
  key: string;
  remoteId: string;
  etag: string;
  date: string;
  time?: string | undefined;
  minutes?: number | undefined;
  summary: string;
  hash: string;
}
export const CHANGE_KINDS = ['move', 'rename', 'delete', 'create'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

// Optional fields also take `undefined`, so that the stored format (zod) fits (as `ParsedEvent`, T5).
export interface EventShape {
  date: string;
  time?: string | undefined;
  minutes?: number | undefined;
  summary: string;
}
export interface ExternalChange {
  key: string;
  kind: ChangeKind;
  remoteId: string;
  before?: EventShape | undefined;
  after?: EventShape | undefined;
}

/** At most once an hour (user, P13); a tap at most once a minute (scheduler). */
export const SYNC_INTERVAL_MS = 3_600_000;
/** Writes per run and connection; the rest follows in the next run. */
export const MAX_WRITES = 500;
/** Waiting changes per connection; beyond that no new ones are recorded. */
export const MAX_PENDING_CHANGES = 200;
/** A timed event without minutes lasts an hour outside, as in the .ics writer (T2). */
export const DEFAULT_EVENT_MINUTES = 60;
/** The key of a change for an event someone created in the calendar „Smutje“. */
export const foreignKey = (remoteId: string): string => `remote-${remoteId}`;

/** FNV-1a over everything that goes out: date, end, time, minutes, summary, description, alarm. */
export function eventHash(e: IcsEvent): string {
  return fnv1a(
    JSON.stringify([
      e.date,
      e.endDate ?? null,
      e.time ?? null,
      e.minutes ?? null,
      e.summary,
      e.description ?? null,
      e.alarmMinutes ?? null,
    ]),
  );
}

/** How an event of Smutje looks outside: a timed one always with minutes. */
export function shapeOf(e: IcsEvent): EventShape {
  if (e.time === undefined) return { date: e.date, summary: e.summary };
  return {
    date: e.date,
    time: e.time,
    minutes: e.minutes ?? DEFAULT_EVENT_MINUTES,
    summary: e.summary,
  };
}

/** The record after Smutje wrote `e` and the service answered with `remoteId` and `etag`. */
export function recordOf(e: IcsEvent, remoteId: string, etag: string): SyncRecord {
  return { key: e.key, remoteId, etag, ...shapeOf(e), hash: eventHash(e) };
}

const shapeOfRecord = (r: SyncRecord): EventShape => ({
  date: r.date,
  ...(r.time === undefined ? {} : { time: r.time }),
  ...(r.minutes === undefined ? {} : { minutes: r.minutes }),
  summary: r.summary,
});
const shapeOfRemote = (r: RemoteEvent): EventShape => ({
  date: r.start.date,
  ...(r.start.time === undefined ? {} : { time: r.start.time }),
  ...(r.minutes === undefined ? {} : { minutes: r.minutes }),
  summary: r.summary,
});
const moved = (a: EventShape, b: EventShape): boolean =>
  a.date !== b.date || a.time !== b.time || a.minutes !== b.minutes;

export interface SyncPlan {
  create: IcsEvent[];
  update: { remoteId: string; event: IcsEvent }[];
  remove: string[];
  changes: ExternalChange[];
  /** Keys whose record goes; the event outside stays. */
  dropRecords: string[];
  /** Records to replace before writing: a new etag, or a hash that forces Smutje's state back later. */
  touch: SyncRecord[];
  /** Foreign events recorded as `create` now; never again. */
  seen: string[];
}

/** One run: first read what changed outside, then what Smutje writes; see ADR-040 for the rules. */
export function planSync(input: {
  local: readonly IcsEvent[];
  remote: readonly RemoteEvent[];
  records: readonly SyncRecord[];
  pending: ReadonlySet<string>;
  seenForeign: ReadonlySet<string>;
  windowStart: string;
}): SyncPlan {
  const records = new Map(input.records.map((r) => [r.key, r]));
  const keyOfRemote = new Map(input.records.map((r) => [r.remoteId, r.key]));
  const waiting = new Set(input.pending);
  const plan: SyncPlan = {
    create: [],
    update: [],
    remove: [],
    changes: [],
    dropRecords: [],
    touch: [],
    seen: [],
  };
  const touch = (record: SyncRecord) => {
    records.set(record.key, record);
    plan.touch.push(record);
  };
  const local = new Map(input.local.map((e) => [e.key, e]));

  for (const remote of input.remote) {
    // A deleted event outside often carries only its id; the record knows its key.
    const key = remote.key ?? keyOfRemote.get(remote.remoteId);
    if (key === undefined) {
      if (remote.deleted || input.seenForeign.has(remote.remoteId)) continue;
      plan.changes.push({
        key: foreignKey(remote.remoteId),
        kind: 'create',
        remoteId: remote.remoteId,
        after: shapeOfRemote(remote),
      });
      plan.seen.push(remote.remoteId);
      continue;
    }
    const record = records.get(key);
    if (record === undefined) {
      // Smutje's own event without a record (after a reset): taken over as its own.
      if (remote.deleted) continue;
      const mine = local.get(key);
      const same =
        mine !== undefined &&
        JSON.stringify(shapeOf(mine)) === JSON.stringify(shapeOfRemote(remote));
      touch({
        key,
        remoteId: remote.remoteId,
        etag: remote.etag,
        ...shapeOfRemote(remote),
        hash: same ? eventHash(mine) : '',
      });
      continue;
    }
    if (remote.etag === record.etag) continue;
    const before = shapeOfRecord(record);
    if (remote.deleted) {
      plan.changes.push({ key, kind: 'delete', remoteId: remote.remoteId, before });
      // Without a record a discard creates the event anew.
      records.delete(key);
      plan.dropRecords.push(key);
      waiting.add(key);
      continue;
    }
    const after = shapeOfRemote(remote);
    const isMove = moved(before, after);
    if (isMove || before.summary !== after.summary) {
      plan.changes.push({
        key,
        kind: isMove ? 'move' : 'rename',
        remoteId: remote.remoteId,
        before,
        after,
      });
      waiting.add(key);
      // An empty hash: once the change is gone, Smutje writes its state back.
      touch({ ...record, etag: remote.etag, hash: '' });
    } else {
      touch({ ...record, etag: remote.etag });
    }
  }

  const byDate = (a: { date: string; key: string }, b: { date: string; key: string }) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  for (const event of [...input.local].sort(byDate)) {
    if (waiting.has(event.key)) continue;
    const record = records.get(event.key);
    if (record === undefined) plan.create.push(event);
    else if (eventHash(event) !== record.hash)
      plan.update.push({ remoteId: record.remoteId, event });
  }
  const gone = [...records.values()].filter((r) => !local.has(r.key) && !waiting.has(r.key));
  for (const record of gone.sort(byDate)) {
    if (record.date >= input.windowStart) plan.remove.push(record.remoteId);
    else plan.dropRecords.push(record.key);
  }

  // At most MAX_WRITES: creates before updates before removes, each by date.
  let left = MAX_WRITES;
  plan.create = plan.create.slice(0, left);
  left -= plan.create.length;
  plan.update = plan.update.slice(0, left);
  left -= plan.update.length;
  plan.remove = plan.remove.slice(0, left);
  return plan;
}

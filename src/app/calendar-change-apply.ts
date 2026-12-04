// Command `calendar-change.apply`: a change from the calendar becomes a change in Smutje (plan entry, shopping trip, own special day, or a new one), together with the end of the change in one command, so undo takes both back (T6, P13, ADR-019, ADR-040).
import {
  calendarChangeSchema,
  calendarSyncSchema,
  type CalendarChange,
} from '../domain/calendar/connection.ts';
import { guessOccasionType } from '../domain/calendar/ical-read.ts';
import type { EventShape } from '../domain/calendar/sync.ts';
import { validate } from '../domain/model/result.ts';
import {
  occasionSchema,
  planEntrySchema,
  shoppingTripSchema,
  type Occasion,
  type PlanEntry,
  type ShoppingTrip,
} from '../domain/model/schema.ts';
import { addDays } from '../domain/model/week.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { changeStatus, targetOf } from './calendar-changes.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getSettings } from './settings.ts';

export type ApplyResult =
  CommandResult<{ tx: number }> | { ok: false; reason: 'read-only' | 'changed-meanwhile' };

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const clampMinutes = (minutes: number | undefined, max: number): number | undefined =>
  minutes === undefined ? undefined : Math.min(max, Math.max(5, minutes));
const shortTitle = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`;

/** The meal's own title without „<Mahlzeit>: “ in front. */
function mealText(summary: string, mealName: string | undefined): string {
  const prefix = mealName === undefined ? '' : `${mealName}: `;
  const text = prefix !== '' && summary.startsWith(prefix) ? summary.slice(prefix.length) : summary;
  return shortTitle(text.trim() === '' ? summary : text.trim(), 200);
}

function timed(after: EventShape, max: number): { time?: string; minutes?: number } {
  if (after.time === undefined) return {};
  const minutes = clampMinutes(after.minutes, max);
  return { time: after.time, ...(minutes === undefined ? {} : { minutes }) };
}

function mealOps(
  store: DocumentStore,
  change: CalendarChange,
  entry: PlanEntry,
  version: number,
): WriteOp[] {
  const { kind, before, after } = change.change;
  if (kind === 'delete')
    return [{ type: 'delete', kind: 'plan-entry', id: entry.id, expectedVersion: version }];
  if (after === undefined) return [];
  let next: PlanEntry = { ...entry };
  if (kind === 'move') {
    delete next.time;
    delete next.minutes;
    next = { ...next, date: after.date, ...timed(after, 600) };
  }
  if (before?.summary !== after.summary) {
    const meal = getSettings(store).meals.find((m) => m.id === entry.mealId);
    // A recipe becomes free text with the new title (P13).
    delete next.recipeId;
    delete next.multiple;
    next.text = mealText(after.summary, meal?.name);
  }
  if (next.origin !== undefined) next.origin = 'manual';
  const checked = validate(planEntrySchema, next);
  if (!checked.ok) return [];
  return [
    {
      type: 'put',
      kind: 'plan-entry',
      id: entry.id,
      expectedVersion: version,
      data: checked.value,
    },
  ];
}

function tripOps(
  change: CalendarChange,
  trip: ShoppingTrip,
  version: number,
  date: string,
  newId: string,
): WriteOp[] {
  const { kind, before, after } = change.change;
  const skipped: ShoppingTrip = {
    ...trip,
    skip: [...new Set([...(trip.skip ?? []), date])].sort(),
  };
  if (kind === 'delete')
    return [
      { type: 'put', kind: 'shopping-trip', id: trip.id, expectedVersion: version, data: skipped },
    ];
  if (after === undefined) return [];
  const title = before?.summary !== after.summary ? shortTitle(after.summary, 80) : trip.title;
  if (kind === 'rename') {
    const renamed: ShoppingTrip = { ...trip, ...(title === undefined ? {} : { title }) };
    return [
      { type: 'put', kind: 'shopping-trip', id: trip.id, expectedVersion: version, data: renamed },
    ];
  }
  // A move: this one date is skipped, a new single trip takes its place.
  const single = validate(shoppingTripSchema, {
    id: newId,
    date: after.date,
    time: after.time ?? trip.time,
    minutes: clampMinutes(after.minutes, 600) ?? trip.minutes,
    ...(title === undefined ? {} : { title }),
    repeatWeekly: false,
  });
  if (!single.ok) return [];
  return [
    { type: 'put', kind: 'shopping-trip', id: trip.id, expectedVersion: version, data: skipped },
    { type: 'put', kind: 'shopping-trip', id: newId, expectedVersion: null, data: single.value },
  ];
}

function occasionOps(
  change: CalendarChange,
  occasion: Occasion,
  version: number,
  date: string,
): WriteOp[] {
  const { kind, before, after } = change.change;
  if (kind === 'delete')
    return [{ type: 'delete', kind: 'occasion', id: occasion.id, expectedVersion: version }];
  if (after === undefined) return [];
  let next: Occasion = { ...occasion };
  if (kind === 'move') {
    // The series moves by as many days as this date did.
    const shift = daysBetween(date, after.date);
    delete next.time;
    delete next.minutes;
    next = {
      ...next,
      date: addDays(occasion.date, shift),
      ...(occasion.endDate === undefined ? {} : { endDate: addDays(occasion.endDate, shift) }),
      ...timed(after, 1440),
    };
  }
  if (before?.summary !== after.summary) next.title = shortTitle(after.summary, 80);
  const checked = validate(occasionSchema, next);
  if (!checked.ok) return [];
  return [
    {
      type: 'put',
      kind: 'occasion',
      id: occasion.id,
      expectedVersion: version,
      data: checked.value,
    },
  ];
}

/** A new special day from a foreign event; its record lets the next run mark it as Smutje's own. */
function createOps(store: DocumentStore, change: CalendarChange, newId: string): WriteOp[] {
  const after = change.change.after;
  if (after === undefined) return [];
  const settings = getSettings(store);
  const title = shortTitle(after.summary.trim() === '' ? '?' : after.summary.trim(), 80);
  const occasion = validate(occasionSchema, {
    id: newId,
    title,
    typeId: guessOccasionType(title, settings.occasionTypes),
    date: after.date,
    ...timed(after, 1440),
    repeat: 'once',
  });
  if (!occasion.ok) return [];
  const ops: WriteOp[] = [
    { type: 'put', kind: 'occasion', id: newId, expectedVersion: null, data: occasion.value },
  ];
  const syncDoc = store.get('calendar-sync', change.connection);
  const sync = calendarSyncSchema.safeParse(syncDoc?.data);
  const shown = getGoogleCategories(store, change.connection).includes('occasions');
  if (syncDoc !== undefined && sync.success && shown) {
    const record = {
      key: `occasion-${newId}-${after.date}`,
      remoteId: change.change.remoteId,
      etag: '',
      ...after,
      hash: '',
    };
    ops.push({
      type: 'put',
      kind: 'calendar-sync',
      id: change.connection,
      expectedVersion: syncDoc.version,
      data: { ...sync.data, records: [...sync.data.records, record] },
    });
  }
  return ops;
}

/** Without occasions in the categories the foreign event stays foreign (no record, so no removal). */
function getGoogleCategories(store: DocumentStore, connection: string): readonly string[] {
  const data = store.get('connection', connection)?.data as
    { options?: { categories?: unknown } } | undefined;
  const categories = data?.options?.categories;
  return Array.isArray(categories)
    ? categories.filter((c): c is string => typeof c === 'string')
    : [];
}

/** Command `calendar-change.apply` (every account, undoable). */
export function applyChange(store: DocumentStore, ctx: CommandContext, id: string): ApplyResult {
  const doc = store.get('calendar-change', id);
  if (doc === undefined) return { ok: false, reason: 'not-found' };
  const parsed = calendarChangeSchema.safeParse(doc.data);
  if (!parsed.success) return { ok: false, reason: 'not-found' };
  const change = parsed.data;
  const status = changeStatus(store, change);
  if (status === 'read-only' || status === 'changed-meanwhile')
    return { ok: false, reason: status };
  const target = targetOf(change.change.key);
  let ops: WriteOp[] = [];
  if (target.kind === 'new') ops = createOps(store, change, ctx.newId());
  else if (target.kind !== 'read-only') {
    const stored = store.get(target.docKind, target.id);
    if (stored === undefined) return { ok: false, reason: 'changed-meanwhile' };
    if (target.kind === 'meal') {
      const entry = planEntrySchema.safeParse(stored.data);
      if (entry.success) ops = mealOps(store, change, entry.data, stored.version);
    } else if (target.kind === 'trip' && target.date !== undefined) {
      const trip = shoppingTripSchema.safeParse(stored.data);
      if (trip.success) ops = tripOps(change, trip.data, stored.version, target.date, ctx.newId());
    } else if (target.date !== undefined) {
      const occasion = occasionSchema.safeParse(stored.data);
      if (occasion.success) ops = occasionOps(change, occasion.data, stored.version, target.date);
    }
  }
  if (ops.length === 0) return { ok: false, reason: 'changed-meanwhile' };
  const result = store.write({ command: 'calendar-change.apply', by: ctx.by, at: ctx.now }, [
    ...ops,
    { type: 'delete', kind: 'calendar-change', id, expectedVersion: doc.version },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

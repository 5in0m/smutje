// Use cases of shopping trips: list, create, change, delete, skip one date; every change is one command and can be undone (T1, P13, ADR-007).
import type { TripEntry } from '../domain/contract/trips.ts';
import { tripDates } from '../domain/calendar/items.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import { MAX_TRIPS, shoppingTripSchema, type ShoppingTrip } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
type Written = CommandResult<{ id: string; version: number; tx: number }>;

/** All valid trips by first date, time, id; invalid documents are counted. */
export function listTrips(store: DocumentStore): { trips: TripEntry[]; invalid: number } {
  const trips: TripEntry[] = [];
  let invalid = 0;
  for (const doc of store.list('shopping-trip')) {
    const parsed = shoppingTripSchema.safeParse(doc.data);
    if (parsed.success) trips.push({ trip: parsed.data, version: doc.version });
    else invalid += 1;
  }
  trips.sort(
    (a, b) =>
      compareText(a.trip.date, b.trip.date) ||
      compareText(a.trip.time, b.trip.time) ||
      compareText(a.trip.id, b.trip.id),
  );
  return { trips: trips.slice(0, MAX_TRIPS), invalid };
}

export function getTrip(store: DocumentStore, id: string): TripEntry | undefined {
  const doc = store.get('shopping-trip', id);
  if (doc === undefined) return undefined;
  const parsed = shoppingTripSchema.safeParse(doc.data);
  return parsed.success ? { trip: parsed.data, version: doc.version } : undefined;
}

function put(trip: ShoppingTrip, expectedVersion: number | null): WriteOp {
  return { type: 'put', kind: 'shopping-trip', id: trip.id, expectedVersion, data: trip };
}

function written(
  store: DocumentStore,
  ctx: CommandContext,
  command: string,
  trip: ShoppingTrip,
  expectedVersion: number | null,
): Written {
  const result = store.write({ command, by: ctx.by, at: ctx.now }, [put(trip, expectedVersion)]);
  if (!result.ok) return conflictOf(result);
  return {
    ok: true,
    value: { id: trip.id, version: result.documents[0]?.version ?? 1, tx: result.tx },
  };
}

const invalid = (findings: Finding[]): Written => ({ ok: false, reason: 'invalid', findings });

/** Command `trip.create`; a sent id does not count; at most `MAX_TRIPS` trips. */
export function createTrip(store: DocumentStore, ctx: CommandContext, input: unknown): Written {
  if (store.list('shopping-trip').length >= MAX_TRIPS) {
    return invalid([{ level: 'error', path: '', code: 'too-many-trips' }]);
  }
  const base = typeof input === 'object' && input !== null ? input : {};
  const checked = validate(shoppingTripSchema, { ...base, id: ctx.newId() });
  if (!checked.ok) return invalid(checked.findings);
  return written(store, ctx, 'trip.create', checked.value, null);
}

/** Command `trip.update`; without `skip` in the request the skipped dates stay as stored. */
export function updateTrip(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  input: unknown,
): Written {
  if (store.get('shopping-trip', id) === undefined) return { ok: false, reason: 'not-found' };
  const stored = getTrip(store, id);
  const base: Record<string, unknown> = {
    ...(typeof input === 'object' && input !== null ? input : {}),
  };
  if (!('skip' in base) && stored?.trip.skip !== undefined) base['skip'] = stored.trip.skip;
  const checked = validate(shoppingTripSchema, { ...base, id });
  if (!checked.ok) return invalid(checked.findings);
  return written(store, ctx, 'trip.update', checked.value, expectedVersion);
}

/** Command `trip.skip`: „Nur diesen auslassen“; the date must be one of the trip's dates. */
export function skipTrip(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  date: string,
): Written {
  const stored = getTrip(store, id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  if (tripDates(stored.trip, date, date).length === 0) {
    return invalid([{ level: 'error', path: 'date', code: 'not-an-occurrence' }]);
  }
  const skip = [...(stored.trip.skip ?? []), date].sort();
  const checked = validate(shoppingTripSchema, { ...stored.trip, skip });
  if (!checked.ok) return invalid(checked.findings);
  return written(store, ctx, 'trip.skip', checked.value, expectedVersion);
}

/** Command `trip.delete`: the trip with all its dates. */
export function deleteTrip(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ tx: number }> {
  if (store.get('shopping-trip', id) === undefined) return { ok: false, reason: 'not-found' };
  const result = store.write({ command: 'trip.delete', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'shopping-trip', id, expectedVersion },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

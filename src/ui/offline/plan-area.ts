// Pure functions on the plan snapshot a device keeps; own writes change only entries, shopping trips and own special days, never seq or settings (ADR-017, T1, T3).
import type { PlanEntryEntry, PlanSnapshot } from '../../domain/contract/plan.ts';
import type { OccasionEntry } from '../../domain/contract/occasions.ts';
import type { TripEntry } from '../../domain/contract/trips.ts';
import type { Occasion, PlanEntry, ShoppingTrip } from '../../domain/model/schema.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Same order as on the server: date, meal order of the settings, id. */
function byDateMealId(snapshot: PlanSnapshot): (a: PlanEntryEntry, b: PlanEntryEntry) => number {
  const meals = snapshot.settings.meals.map((meal) => meal.id);
  const index = (id: string): number => {
    const found = meals.indexOf(id);
    return found < 0 ? meals.length : found;
  };
  return (a, b) =>
    compareText(a.entry.date, b.entry.date) ||
    index(a.entry.mealId) - index(b.entry.mealId) ||
    compareText(a.entry.id, b.entry.id);
}

export function planEntryOf(snapshot: PlanSnapshot, id: string): PlanEntryEntry | undefined {
  return snapshot.entries.find((entry) => entry.entry.id === id);
}

/** Inserts the entry or replaces the one with the same id. */
export function withPlanEntry(
  snapshot: PlanSnapshot,
  entry: PlanEntry,
  version: number,
): PlanSnapshot {
  const others = snapshot.entries.filter((e) => e.entry.id !== entry.id);
  return { ...snapshot, entries: [...others, { entry, version }].sort(byDateMealId(snapshot)) };
}

export function withoutPlanEntry(snapshot: PlanSnapshot, id: string): PlanSnapshot {
  return { ...snapshot, entries: snapshot.entries.filter((e) => e.entry.id !== id) };
}

/** The entries of one day, optionally of one meal, in the order of the snapshot. */
export function entriesOn(snapshot: PlanSnapshot, date: string, mealId?: string): PlanEntry[] {
  return snapshot.entries
    .map((e) => e.entry)
    .filter((entry) => entry.date === date && (mealId === undefined || entry.mealId === mealId));
}

const byDateTimeId = (a: TripEntry, b: TripEntry): number =>
  compareText(a.trip.date, b.trip.date) ||
  compareText(a.trip.time, b.trip.time) ||
  compareText(a.trip.id, b.trip.id);

/** Inserts the shopping trip or replaces the one with the same id, in the order of the server (T1). */
export function withTrip(
  snapshot: PlanSnapshot,
  trip: ShoppingTrip,
  version: number,
): PlanSnapshot {
  const others = snapshot.trips.filter((t) => t.trip.id !== trip.id);
  return { ...snapshot, trips: [...others, { trip, version }].sort(byDateTimeId) };
}

export function withoutTrip(snapshot: PlanSnapshot, id: string): PlanSnapshot {
  return { ...snapshot, trips: snapshot.trips.filter((t) => t.trip.id !== id) };
}

const byOccasionOrder = (a: OccasionEntry, b: OccasionEntry): number =>
  compareText(a.occasion.date, b.occasion.date) ||
  a.occasion.title.localeCompare(b.occasion.title, 'de') ||
  compareText(a.occasion.id, b.occasion.id);

/** Inserts the special day or replaces the one with the same id, in the order of the server (T3). */
export function withOccasion(
  snapshot: PlanSnapshot,
  occasion: Occasion,
  version: number,
): PlanSnapshot {
  const others = snapshot.occasions.filter((o) => o.occasion.id !== occasion.id);
  return { ...snapshot, occasions: [...others, { occasion, version }].sort(byOccasionOrder) };
}

export function withoutOccasion(snapshot: PlanSnapshot, id: string): PlanSnapshot {
  return { ...snapshot, occasions: snapshot.occasions.filter((o) => o.occasion.id !== id) };
}

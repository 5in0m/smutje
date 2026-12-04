// Pure functions of the pantry: expiry, order, grouping by location, suggested location. Today is always a parameter (ADR-011).
import type { Aisle, Food, PantryItem } from './schema.ts';

export type ExpiryState = 'expired' | 'soon' | 'ok' | 'none';

const DAY_MS = 86_400_000;

function utcDay(date: string): number {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Whole days from `today` to `bestBefore`; negative = expired. Both `YYYY-MM-DD`. */
export function daysUntil(bestBefore: string, today: string): number {
  return Math.round((utcDay(bestBefore) - utcDay(today)) / DAY_MS);
}

export function expiryState(
  bestBefore: string | undefined,
  today: string,
  soonDays: number,
): ExpiryState {
  if (bestBefore === undefined) return 'none';
  const days = daysUntil(bestBefore, today);
  if (days < 0) return 'expired';
  return days <= soonDays ? 'soon' : 'ok';
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byName = (a: PantryItem, b: PantryItem): number =>
  a.name.localeCompare(b.name, 'de') || compareText(a.id, b.id);
const byDateThenName = (a: PantryItem, b: PantryItem): number =>
  compareText(a.bestBefore ?? '', b.bestBefore ?? '') || byName(a, b);

/** Expired and soon to expire, by date ascending, then name (de). */
export function expiringSoon(
  items: readonly PantryItem[],
  today: string,
  soonDays: number,
): PantryItem[] {
  return items
    .filter((item) => {
      const state = expiryState(item.bestBefore, today, soonDays);
      return state === 'expired' || state === 'soon';
    })
    .sort(byDateThenName);
}

const GROUP_ORDER: readonly ExpiryState[] = ['expired', 'soon', 'ok', 'none'];

/** Order: expired, soon, ok (by date), without date; within a group by name (de), then id. */
export function sortPantry(
  items: readonly PantryItem[],
  today: string,
  soonDays: number,
): PantryItem[] {
  const rank = (item: PantryItem): number =>
    GROUP_ORDER.indexOf(expiryState(item.bestBefore, today, soonDays));
  return [...items].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    return rank(a) === 3 ? byName(a, b) : byDateThenName(a, b);
  });
}

/** A proposal only: chilled → fridge, frozen → freezer, Drogerie → bath, Haushalt and Garten → household cupboard (P29), else the pantry; a missing id falls back to the pantry, then to the first location. */
export function suggestLocation(
  aisle: Aisle | undefined,
  locations: readonly { id: string }[],
): string {
  const wanted =
    aisle === 'kuehlregal'
      ? 'kuehlschrank'
      : aisle === 'tiefkuehl'
        ? 'tiefkuehler'
        : aisle === 'drogerie'
          ? 'bad'
          : aisle === 'haushalt' || aisle === 'garten'
            ? 'haushaltsschrank'
            : 'vorratsschrank';
  // Chilled and frozen things never land in the pantry cupboard; household articles do.
  const tries =
    wanted === 'bad' || wanted === 'haushaltsschrank' ? [wanted, 'vorratsschrank'] : [wanted];
  const found = tries.find((id) => locations.some((location) => location.id === id));
  return found ?? locations[0]?.id ?? wanted;
}

/** The household's own location of the food if it exists, else from the aisle (V10). */
export function locationFor(
  food: Pick<Food, 'aisle' | 'locationId'> | undefined,
  locations: readonly { id: string }[],
): string {
  const own = food?.locationId;
  if (own !== undefined && locations.some((location) => location.id === own)) return own;
  return suggestLocation(food?.aisle, locations);
}

/** Groups in the order of the locations; unknown `locationId`s form a last group with `id: ''`. Empty locations are left out. */
export function groupByLocation(
  items: readonly PantryItem[],
  locations: readonly { id: string; name: string }[],
): { location: { id: string; name: string }; items: PantryItem[] }[] {
  const groups = locations.map((location) => ({
    location,
    items: items.filter((item) => item.locationId === location.id),
  }));
  const known = new Set(locations.map((location) => location.id));
  groups.push({
    location: { id: '', name: '' },
    items: items.filter((item) => !known.has(item.locationId)),
  });
  return groups.filter((group) => group.items.length > 0);
}

// Merging equal pantry entries of one location: which entries belong together and what the merged entry is (K9, ADR-011).
import { stockUnitOf } from '../ingredients/unit-of.ts';
import { convertFor } from './measure.ts';
import type { FoodMeasures, PantryItem } from './schema.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Entries that merge: same location, same food, same product (or both none); never leftovers or entries with a photo. */
export function mergeGroups(items: readonly PantryItem[]): PantryItem[][] {
  const groups = new Map<string, PantryItem[]>();
  for (const item of items) {
    if (item.leftover !== undefined || item.photoId !== undefined) continue;
    const key = JSON.stringify([item.locationId, item.foodId ?? null, item.productId ?? null]);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [item]);
    else group.push(item);
  }
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => [...group].sort((a, b) => compareText(a.id, b.id)));
}

/** One entry with the sum in the unit of the first and the earliest best-before; undefined if an amount is missing or does not convert. */
export function mergeItems(
  group: readonly PantryItem[],
  measures: FoodMeasures,
): PantryItem | undefined {
  const sorted = [...group].sort((a, b) => compareText(a.id, b.id));
  const first = sorted[0];
  if (first === undefined || first.amount === undefined) return undefined;
  let sum = 0;
  let bestBefore: string | undefined;
  for (const item of sorted) {
    if (item.amount === undefined) return undefined;
    const converted = convertFor(
      item.amount,
      stockUnitOf(item, measures),
      stockUnitOf(first, measures),
      measures,
    );
    if (converted === undefined) return undefined;
    sum += converted;
    if (
      item.bestBefore !== undefined &&
      (bestBefore === undefined || item.bestBefore < bestBefore)
    ) {
      bestBefore = item.bestBefore;
    }
  }
  const merged: PantryItem = { ...first, amount: Math.round(sum * 1000) / 1000 };
  delete merged.bestBefore;
  return bestBefore === undefined ? merged : { ...merged, bestBefore };
}

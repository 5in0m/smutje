// What runs short: foods kept „never empty“ with an optional minimum, counted over all locations; closed packs only when the minimum is in packs (P34, V10, ADR-053).
import { measuresOf } from '../foods/measures.ts';
import { stockUnitOf } from '../ingredients/unit-of.ts';
import { convertFor } from './measure.ts';
import { packUnitOf, stockView } from './package.ts';
import {
  MEASURE_COUNT_UNITS,
  type Food,
  type FoodMeasures,
  type PantryItem,
  type Product,
} from './schema.ts';
import { PACK_UNITS, countUnitOf, type UnitCode } from './units.ts';

export interface ShortItem {
  food: Food;
  /** What is missing to reach the minimum; undefined without a minimum (then nothing is there). */
  missing?: { amount: number; unit: UnitCode };
  /** What counts now: closed packs or the amount in `missing.unit`; 0 without entries. */
  have: number;
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const ceil2 = (value: number): number => Math.ceil(value * 100 - 1e-6) / 100;

/** A count unit that is also the count unit of a pack (`packung`, `flasche`, `dose`, `becher`, `stueck`). */
export function isPackUnit(unit: UnitCode): boolean {
  return (PACK_UNITS as readonly string[]).includes(unit);
}

/** The pantry items that count for a food: every location, never a leftover. */
export function keptItems(foodId: string, pantry: readonly PantryItem[]): PantryItem[] {
  return pantry.filter((item) => item.foodId === foodId && item.leftover === undefined);
}

/**
 * Closed packs of one item for a minimum in `unit`: a product whose count unit is `unit` by `stockView`,
 * else an amount in exactly `unit`, rounded down; otherwise 0.
 */
export function closedPacks(
  item: PantryItem,
  unit: UnitCode,
  products: ReadonlyMap<string, Product>,
  measures: FoodMeasures = {},
): number {
  const product = item.productId === undefined ? undefined : products.get(item.productId);
  if (product !== undefined && countUnitOf(packUnitOf(product)) === unit) {
    const view = stockView(item, product);
    if (view !== undefined) return view.packs;
  }
  if (item.amount !== undefined && stockUnitOf(item, measures) === unit)
    return Math.floor(item.amount + 1e-9);
  return 0;
}

/** What counts now for a minimum in `unit`: closed packs, or the amount of the same family in `unit`. */
export function keepHave(
  unit: UnitCode,
  items: readonly PantryItem[],
  products: ReadonlyMap<string, Product>,
  measures: FoodMeasures,
): number {
  let have = 0;
  for (const item of items) {
    const itemUnit = stockUnitOf(item, measures);
    if (isPackUnit(unit)) {
      const packs = closedPacks(item, unit, products, measures);
      // A count unit with a weight (Stück) has no real pack: stock in g or ml counts over the measures (K8).
      const weighs = (MEASURE_COUNT_UNITS as readonly string[]).includes(unit);
      const other = item.amount !== undefined && itemUnit !== undefined && itemUnit !== unit;
      if (packs === 0 && weighs && other) {
        have += convertFor(item.amount ?? 0, itemUnit, unit, measures) ?? 0;
      } else have += packs;
    } else if (item.amount !== undefined && itemUnit !== undefined) {
      have += convertFor(item.amount, itemUnit, unit, measures) ?? 0;
    }
  }
  return have;
}

/**
 * The foods with `keep` that run short, sorted by name (de), then id. Without a minimum a food is short
 * when no item is there; with one when less than the minimum counts.
 */
export function shortOfKeep(input: {
  foods: readonly Food[];
  pantry: readonly PantryItem[];
  products: readonly Product[];
}): ShortItem[] {
  const products = new Map(input.products.map((product) => [product.id, product]));
  const short: ShortItem[] = [];
  for (const food of input.foods) {
    const { keep } = food;
    if (keep === undefined) continue;
    const items = keptItems(food.id, input.pantry);
    if (keep.min === undefined || keep.unit === undefined) {
      if (items.length === 0) short.push({ food, have: 0 });
      continue;
    }
    const have = keepHave(keep.unit, items, products, measuresOf(food));
    if (have >= keep.min - 1e-9) continue;
    short.push({ food, missing: { amount: ceil2(keep.min - have), unit: keep.unit }, have });
  }
  return short.sort(
    (a, b) => a.food.name.localeCompare(b.food.name, 'de') || compareText(a.food.id, b.food.id),
  );
}

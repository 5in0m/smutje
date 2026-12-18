// „Gekocht“: what a cooked plan entry would take from the pantry, earliest best-before first, and what is missing; only a proposal the user confirms (ARCHITECTURE.md §7, ADR-011, ADR-045, ADR-057).
import { measuresOf } from '../foods/measures.ts';
import { normalizeName } from '../foods/normalize.ts';
import { stockUnitOf, unitOf } from '../ingredients/unit-of.ts';
import { convertFor } from './measure.ts';
import { inFill, isCountOnly } from './package.ts';
import { personFactor } from './scale.ts';
import type { Food, PantryItem, PlanEntry, Product, Recipe, Settings } from './schema.ts';
import { skipsSpice } from './spices.ts';
import type { UnitCode } from './units.ts';

/** One pantry item to take from, or what is missing; `take` in the unit of the pantry item, `shortBy` in that of the ingredient. */
export interface ConsumeLine {
  ingredientName: string;
  foodId?: string;
  amount?: number;
  unit?: UnitCode;
  pantryItemId?: string;
  take?: number;
  shortBy?: number;
}

/** At most this many names of ingredients without a food. */
export const MAX_UNMATCHED = 50;

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Earliest best-before first, without a date last, then id. */
function byExpiry(a: PantryItem, b: PantryItem): number {
  if (a.bestBefore !== b.bestBefore) {
    if (a.bestBefore === undefined) return 1;
    if (b.bestBefore === undefined) return -1;
    return compareText(a.bestBefore, b.bestBefore);
  }
  return compareText(a.id, b.id);
}

/**
 * For each ingredient with a food and an amount: the need as in the shopping list, taken from the
 * pantry items of the same food that convert with its measures (ADR-057), earliest best-before first; an item without amount is
 * never taken (since V10 also a former „Immer da“, ADR-053). Several ingredients of one food share the stock.
 * `unmatched` names the ingredients without a food in recipe order, once per normalized name,
 * without the household's ignored texts. With `only` (indexes into `recipe.ingredients`) only those
 * ingredients count, the others appear nowhere (ADR-045). An ingredient in the count unit of a
 * product with a fill counts in that fill (1 flasche → 750 ml); stock of a product without fill in
 * another unit is only „present“: no line, nothing taken, nothing short (ADR-048).
 */
export function planConsumption(input: {
  entry: Pick<PlanEntry, 'persons' | 'multiple'>;
  recipe: Recipe;
  pantry: readonly PantryItem[];
  foods: readonly Food[];
  products: readonly Product[];
  settings: Settings;
  only?: ReadonlySet<number>;
}): { lines: ConsumeLine[]; unmatched: string[] } {
  const { entry, recipe, settings } = input;
  const factor =
    recipe.basis.kind === 'fixed'
      ? (entry.multiple ?? 1)
      : personFactor(entry.persons, settings.scaling);
  const left = new Map(input.pantry.map((item) => [item.id, item.amount ?? 0]));
  const lines: ConsumeLine[] = [];
  const ignored = new Set(settings.ignoredTerms ?? []);
  const unmatched = new Map<string, string>();
  const products = new Map(input.products.map((product) => [product.id, product]));
  for (const [index, ingredient] of recipe.ingredients.entries()) {
    if (input.only !== undefined && !input.only.has(index)) continue;
    const key = normalizeName(ingredient.name);
    if (ingredient.foodId === undefined && key !== '' && !ignored.has(key) && !unmatched.has(key)) {
      unmatched.set(key, ingredient.name.trim());
    }
    const { foodId } = ingredient;
    if (foodId === undefined || ingredient.amount === undefined) continue;
    const food = input.foods.find((f) => f.id === foodId);
    if (skipsSpice(recipe, food)) continue; // basic spice: no line, nothing short (M9, ADR-058)
    const measures = measuresOf(food);
    const ofFood = input.pantry.filter((item) => item.foodId === foodId);
    const { amount: need, unit } = inFill(
      { foodId, amount: ingredient.amount * factor, unit: unitOf(ingredient, measures) },
      input.products,
    );
    const base = {
      ingredientName: ingredient.name,
      foodId,
      amount: round2(need),
      ...(unit === undefined ? {} : { unit }),
    };
    let rest = need;
    const candidates = ofFood
      .filter(
        (item) =>
          item.amount !== undefined &&
          convertFor(1, unit, stockUnitOf(item, measures), measures) !== undefined,
      )
      .sort(byExpiry);
    if (candidates.length === 0 && ofFood.some((item) => isCountOnly(item, products))) continue;
    const taken: ConsumeLine[] = [];
    for (const item of candidates) {
      if (rest <= 1e-9) break;
      const stock = left.get(item.id) ?? 0;
      const itemUnit = stockUnitOf(item, measures);
      const wanted = convertFor(rest, unit, itemUnit, measures);
      if (stock <= 1e-9 || wanted === undefined) continue;
      const take = Math.min(stock, wanted);
      left.set(item.id, stock - take);
      rest -= convertFor(take, itemUnit, unit, measures) ?? take;
      taken.push({ ...base, pantryItemId: item.id, take: round2(take) });
    }
    const shortBy = round2(rest);
    if (shortBy > 0) {
      const last = taken.pop();
      taken.push({ ...(last ?? base), shortBy });
    }
    lines.push(...taken);
  }
  return { lines, unmatched: [...unmatched.values()].slice(0, MAX_UNMATCHED) };
}

export interface MissingIngredient {
  name: string;
  reason: 'short' | 'none' | 'no-food';
  /** Only with `short` and `none`: what is missing, in the unit of the ingredient. */
  short?: { amount: number; unit?: UnitCode };
}

/** What the pantry lacks for cooking; a warning only, the user may go on (P23). */
export function missingForCooking(result: {
  lines: readonly ConsumeLine[];
  unmatched: readonly string[];
}): MissingIngredient[] {
  const byName = new Map<string, { short: number; unit?: UnitCode; stocked: boolean }>();
  for (const line of result.lines) {
    const known = byName.get(line.ingredientName) ?? {
      short: 0,
      ...(line.unit === undefined ? {} : { unit: line.unit }),
      stocked: false,
    };
    known.short += line.shortBy ?? 0;
    known.stocked ||= line.pantryItemId !== undefined;
    byName.set(line.ingredientName, known);
  }
  const missing: MissingIngredient[] = [];
  for (const [name, { short, unit, stocked }] of byName) {
    if (short <= 0) continue;
    missing.push({
      name,
      reason: stocked ? 'short' : 'none',
      short: { amount: round2(short), ...(unit === undefined ? {} : { unit }) },
    });
  }
  return [...missing, ...result.unmatched.map((name) => ({ name, reason: 'no-food' as const }))];
}

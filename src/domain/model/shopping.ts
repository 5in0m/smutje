// The shopping list as pure functions: key of a line, list from plan, pantry and products, differences, estimated total, status from events (ARCHITECTURE.md §7, ADR-012, ADR-013, ADR-017, ADR-057).
import { measuresOf } from '../foods/measures.ts';
import { baseUnitOf, convertFor } from './measure.ts';
import { inFill } from './package.ts';
import { personFactor } from './scale.ts';
import {
  addKeep,
  applyKeep,
  calcFamily,
  familyOf,
  familyUnit,
  type Group,
} from './shopping-keep.ts';
import { toCook } from './prepared.ts';
import { pickProduct, productFields } from './shopping-product.ts';
import { skipsSpice } from './spices.ts';
import { sortLines } from './stores.ts';
import {
  type Food,
  type FoodMeasures,
  type Ingredient,
  type LineStatus,
  type PantryItem,
  type PlanEntry,
  type Product,
  type Recipe,
  type Settings,
  type ShoppingEvent,
  type ShoppingLine,
} from './schema.ts';
import { toBase, type UnitCode } from './units.ts';

export { calcFamily, productFields, sortLines };

/** Count units the list rounds up to whole numbers after summing; the recipe view does not (ADR-008). */
export const WHOLE_COUNT_UNITS: readonly UnitCode[] = [
  'stueck',
  'zehe',
  'scheibe',
  'dose',
  'packung',
  'becher',
  'flasche',
  'bund',
];

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const round2 = (value: number): number => Math.round(value * 100) / 100;
const normalizeName = (name: string): string =>
  name.trim().toLocaleLowerCase('de').replace(/\s+/g, ' ');

/** With a food `<foodId>|<family>`, else `name|<name in lower case, single spaces>|<unit or ->`. */
export function lineKey(line: {
  foodId?: string | undefined;
  name: string;
  unit?: UnitCode | undefined;
}): string {
  if (line.foodId !== undefined) return `${line.foodId}|${familyOf(line.unit)}`;
  return `name|${normalizeName(line.name)}|${line.unit ?? '-'}`;
}

/** Back from the base unit: from 1000 g on kg, from 1000 ml on l; count units of the list rounded up. */
function amountOut(group: Group): { amount: number; unit: UnitCode | undefined } | undefined {
  const value = group.amount;
  if (value === undefined) return undefined;
  if (group.family === 'mass') {
    return value >= 1000
      ? { amount: round2(value / 1000), unit: 'kg' }
      : { amount: round2(value), unit: 'g' };
  }
  if (group.family === 'volume') {
    return value >= 1000
      ? { amount: round2(value / 1000), unit: 'l' }
      : { amount: round2(value), unit: 'ml' };
  }
  const whole = group.unit !== undefined && WHOLE_COUNT_UNITS.includes(group.unit);
  return { amount: whole ? Math.ceil(value - 1e-9) : round2(value), unit: group.unit };
}

/** Subtracts the pantry of the same food converted with its measures; what does not convert marks `inPantry` (ADR-057); a line without amount drops when the food is in the pantry with an amount (P55). */
function applyPantry(
  group: Group,
  pantry: readonly PantryItem[],
  measures: FoodMeasures,
): { drop: boolean; inPantry: boolean } {
  let inPantry = false;
  if (group.foodId === undefined) return { drop: false, inPantry };
  if (
    group.amount === undefined &&
    pantry.some(
      (item) =>
        item.foodId === group.foodId && item.amount !== undefined && item.leftover === undefined,
    )
  ) {
    return { drop: true, inPantry: false };
  }
  const target = baseUnitOf(group.family, group.unit);
  for (const item of pantry) {
    if (item.foodId !== group.foodId) continue;
    const stock =
      item.amount === undefined ? undefined : convertFor(item.amount, item.unit, target, measures);
    if (stock === undefined || group.amount === undefined) {
      inPantry = true;
      continue;
    }
    group.amount -= stock;
  }
  return { drop: group.amount !== undefined && group.amount <= 1e-9, inPantry };
}

/** One ingredient of a planned recipe, already in the fill of a product (ADR-048). */
interface Need {
  ingredient: Ingredient;
  recipeId: string;
  amount: number;
  unit: UnitCode | undefined;
}

/**
 * Lines for the plan entries from `from` to `to` that are not cooked and have a recipe: amounts per
 * person times `personFactor` (fixed basis: `multiple ?? 1`), unrounded until the sum; minus pantry;
 * with the product whose pack fits. An ingredient in the count unit of a product with a fill counts in
 * that fill (ADR-048). The same input always gives the same list.
 */
export function buildShoppingList(input: {
  from: string;
  to: string;
  plan: readonly PlanEntry[];
  recipes: readonly Recipe[];
  pantry: readonly PantryItem[];
  products: readonly Product[];
  foods: readonly Food[];
  settings: Settings;
}): ShoppingLine[] {
  const foods = new Map(input.foods.map((food) => [food.id, food]));
  const recipes = new Map(input.recipes.map((recipe) => [recipe.id, recipe]));
  const entries = input.plan
    .filter(
      (e) => e.date >= input.from && e.date <= input.to && toCook(e) && e.recipeId !== undefined,
    )
    .sort(
      (a, b) =>
        compareText(a.date, b.date) || compareText(a.mealId, b.mealId) || compareText(a.id, b.id),
    );
  const needs: Need[] = [];
  for (const entry of entries) {
    const recipe = recipes.get(entry.recipeId ?? '');
    if (recipe === undefined) continue;
    const factor =
      recipe.basis.kind === 'fixed'
        ? (entry.multiple ?? 1)
        : personFactor(entry.persons, input.settings.scaling);
    for (const ingredient of recipe.ingredients) {
      // A basic spice never reaches the list; the minimum stock still may (M9, ADR-058).
      if (skipsSpice(recipe, foods.get(ingredient.foodId ?? ''))) continue;
      // A bottle of a product with a fill counts in that fill, so it adds up with ml (ADR-048).
      const filled = inFill(
        {
          foodId: ingredient.foodId,
          amount: (ingredient.amount ?? 0) * factor,
          unit: ingredient.unit,
        },
        input.products,
      );
      needs.push({ ingredient, recipeId: recipe.id, amount: filled.amount, unit: filled.unit });
    }
  }
  // One family per food, so that a food stands once, in the unit it is kept in (P38, ADR-057).
  const families = new Map<string, { unit: UnitCode | undefined; measures: FoodMeasures }>();
  for (const need of needs) {
    const { foodId } = need.ingredient;
    if (foodId === undefined || families.has(foodId)) continue;
    const food = foods.get(foodId);
    const units = needs.filter((n) => n.ingredient.foodId === foodId).map((n) => n.unit);
    const family = calcFamily(foodId, units, {
      food,
      pantry: input.pantry,
      products: input.products,
    });
    families.set(foodId, { unit: familyUnit(family), measures: measuresOf(food) });
  }
  const groups = new Map<string, Group>();
  for (const { ingredient, recipeId, ...need } of needs) {
    const calc = ingredient.foodId === undefined ? undefined : families.get(ingredient.foodId);
    const converted =
      calc === undefined ? undefined : convertFor(need.amount, need.unit, calc.unit, calc.measures);
    const unit = converted === undefined ? need.unit : calc?.unit;
    const amount = converted ?? need.amount;
    const key = lineKey({ ...ingredient, unit });
    let group = groups.get(key);
    if (group === undefined) {
      const food = ingredient.foodId === undefined ? undefined : foods.get(ingredient.foodId);
      group = {
        key,
        name: food?.name ?? ingredient.name,
        foodId: ingredient.foodId,
        family: familyOf(unit),
        unit,
        amount: undefined,
        recipeIds: new Set(),
        keep: false,
      };
      groups.set(key, group);
    }
    group.recipeIds.add(recipeId);
    if (ingredient.amount === undefined) continue;
    const base = unit === undefined ? amount : toBase(amount, unit);
    group.amount = (group.amount ?? 0) + base;
  }
  const keepDrop = addKeep(groups, input.foods, input.pantry, input.products);
  const lines: ShoppingLine[] = [];
  for (const group of groups.values()) {
    if (keepDrop.has(group)) continue;
    const { drop, inPantry } = group.target
      ? applyKeep(group, input.pantry)
      : applyPantry(
          group,
          input.pantry,
          measuresOf(group.foodId === undefined ? undefined : foods.get(group.foodId)),
        );
    if (drop) continue;
    const out = amountOut(group);
    const food = group.foodId === undefined ? undefined : foods.get(group.foodId);
    const line: ShoppingLine = {
      key: group.key,
      name: group.name,
      ...(group.foodId === undefined ? {} : { foodId: group.foodId }),
      ...(out === undefined ? {} : { amount: out.amount }),
      ...(out?.unit === undefined ? {} : { unit: out.unit }),
      aisle: food?.aisle ?? 'sonstiges',
      inPantry,
      manual: false,
      recipeIds: [...group.recipeIds].sort(compareText).slice(0, 50),
      ...(group.keep ? { keep: true as const } : {}),
    };
    if (group.foodId !== undefined && out !== undefined) {
      const chosen = pickProduct(group.foodId, out, input.products);
      if (chosen !== undefined) Object.assign(line, productFields(chosen.product, chosen.packs));
    }
    lines.push(line);
  }
  return sortLines(lines);
}

export interface ListDiff {
  added: ShoppingLine[];
  changed: { before: ShoppingLine; after: ShoppingLine }[];
  removed: ShoppingLine[];
}

/** JSON with sorted keys, so that the field order does not count. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => compareText(a, b)))
      : v,
  );
}

/** Lines are recognized by `key`, not by position. */
export function diffShoppingLists(
  before: readonly ShoppingLine[],
  after: readonly ShoppingLine[],
): ListDiff {
  const old = new Map(before.map((line) => [line.key, line]));
  const next = new Set(after.map((line) => line.key));
  const diff: ListDiff = { added: [], changed: [], removed: [] };
  for (const line of after) {
    const was = old.get(line.key);
    if (was === undefined) diff.added.push(line);
    else if (canonical(was) !== canonical(line)) diff.changed.push({ before: was, after: line });
  }
  diff.removed = before.filter((line) => !next.has(line.key));
  return diff;
}

/** Sum of packs × price per pack in cents; `unknown` counts lines without packs or price. */
export function estimateTotalCents(lines: readonly ShoppingLine[]): {
  cents: number;
  unknown: number;
} {
  let cents = 0;
  let unknown = 0;
  for (const line of lines) {
    if (line.packs === undefined || line.unitPriceCents === undefined) unknown += 1;
    else cents += line.packs * line.unitPriceCents;
  }
  return { cents, unknown };
}

/**
 * planned → bought | not-bought · not-bought → discarded | planned · everything else false (ADR-017);
 * planned → planned only with a store („Anderswo planen“, ADR-014).
 */
export function canTransition(from: LineStatus, to: LineStatus, toStore = false): boolean {
  if (from === 'planned')
    return to === 'bought' || to === 'not-bought' || (to === 'planned' && toStore);
  if (from === 'not-bought') return to === 'discarded' || to === 'planned';
  return false;
}

/**
 * Heads are events that no other event names in `basedOn` or `resolves`, sorted by `at`, then id.
 * No event → planned; one head → its status; several → conflict. Decided by `basedOn`, never by the clock.
 */
export function lineState(events: readonly ShoppingEvent[]): {
  status: LineStatus | 'conflict';
  heads: ShoppingEvent[];
} {
  const named = new Set<string>();
  for (const event of events) {
    if (event.basedOn !== null) named.add(event.basedOn);
    for (const id of event.resolves ?? []) named.add(id);
  }
  const heads = events
    .filter((event) => !named.has(event.id))
    .sort((a, b) => compareText(a.at, b.at) || compareText(a.id, b.id));
  const [only] = heads;
  if (heads.length > 1) return { status: 'conflict', heads };
  return { status: only?.status ?? 'planned', heads };
}

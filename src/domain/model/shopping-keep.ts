// The minimum stock on the shopping list: what a food kept „never empty“ needs in the family of its line, open and closed stock apart;
// the family a food is summed in (P34, V10, ADR-053, P38, ADR-057).
import { closedPacks, isPackUnit, keepHave, keptItems } from './keep.ts';
import { productForUnit } from './package.ts';
import {
  MEASURE_COUNT_UNITS,
  type Food,
  type Pack,
  type PantryItem,
  type Product,
} from './schema.ts';
import { baseUnitOf, convertFor } from './measure.ts';
import { measuresOf } from '../foods/measures.ts';
import { stockUnitOf } from '../ingredients/unit-of.ts';
import { toBase, UNIT_CODES, unitFamily, type UnitCode } from './units.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** `mass`, `volume`, the count unit itself, or `-` without a unit. */
export function familyOf(unit: UnitCode | undefined): string {
  if (unit === undefined) return '-';
  const family = unitFamily(unit);
  return family === 'count' ? unit : family;
}

/** A minimum in the family of a line: everything in the base unit (g, ml) or in the count unit. */
export interface KeepTarget {
  family: string;
  unit: UnitCode;
  min: number;
  /** Closed stock that counts for the minimum. */
  closed: number;
  /** Stock of the family that is not closed: the rest of opened packs; used up by recipes first. */
  open: number;
}

/** Base amount of one closed pack of the item: the fill of its product, else 1 of the count unit. */
function packSize(item: PantryItem, products: ReadonlyMap<string, Product>): number {
  const fill = item.productId === undefined ? undefined : products.get(item.productId)?.pack;
  return fill === undefined ? 1 : toBase(fill.amount, fill.unit);
}

/**
 * The target of a food with a minimum. A minimum in packs goes into the fill of the product whose count
 * unit it is (2 packung → 2000 ml), else stays in packs; any other minimum counts all stock as closed.
 */
export function keepTarget(
  food: Food,
  pantry: readonly PantryItem[],
  products: readonly Product[],
): KeepTarget | undefined {
  const min = food.keep?.min;
  const unit = food.keep?.unit;
  if (min === undefined || unit === undefined) return undefined;
  const byId = new Map(products.map((product) => [product.id, product]));
  const items = keptItems(food.id, pantry);
  const measures = measuresOf(food);
  if (!isPackUnit(unit)) {
    const family = familyOf(unit);
    const base = familyUnit(family);
    let closed = 0;
    for (const item of items) {
      if (item.amount === undefined) continue;
      if (familyOf(item.unit) === family) {
        closed += item.unit === undefined ? item.amount : toBase(item.amount, item.unit);
        continue;
      }
      const converted = convertFor(item.amount, item.unit, base, measures);
      if (converted !== undefined && base !== undefined) closed += toBase(converted, base);
    }
    return { family, unit, min: toBase(min, unit), closed, open: 0 };
  }
  const fill = productForUnit(food.id, unit, products)?.pack;
  const lineUnit = fill?.unit ?? unit;
  const family = familyOf(lineUnit);
  const size = fill === undefined ? 1 : toBase(fill.amount, fill.unit);
  let open = 0;
  for (const item of items) {
    if (item.amount === undefined || item.unit === undefined || familyOf(item.unit) !== family) {
      continue;
    }
    const packs = closedPacks(item, unit, byId);
    open += toBase(item.amount, item.unit) - (packs > 0 ? packs * packSize(item, byId) : 0);
  }
  const have = keepHave(unit, items, byId, measures);
  return { family, unit: lineUnit, min: min * size, closed: have * size, open: Math.max(0, open) };
}

/** `max(0, recipe − open) + min − closed`, never below 0; `recipe` in the base unit of the target. */
export function keepNeed(recipe: number, target: KeepTarget): number {
  return Math.max(0, Math.max(0, recipe - target.open) + target.min - target.closed);
}

/** The fill of the food's product with a fill: newest price first, then name (de), then id. */
export function firstFill(foodId: string, products: readonly Product[]): Pack | undefined {
  const candidates = products
    .filter((product) => product.foodId === foodId && product.pack !== undefined)
    .sort(
      (a, b) =>
        compareText(b.prices.at(-1)?.at ?? '', a.prices.at(-1)?.at ?? '') ||
        a.name.localeCompare(b.name, 'de') ||
        compareText(a.id, b.id),
    );
  return candidates[0]?.pack;
}

/** A pantry unit that can lead the family: mass, volume or a count unit with a weight (ADR-057). */
const leadsFamily = (unit: UnitCode): boolean =>
  unitFamily(unit) !== 'count' || (MEASURE_COUNT_UNITS as readonly string[]).includes(unit);

/**
 * The family a food is summed in on the list, first rule that fits (P38, ADR-057): the minimum stock
 * (a pack unit in the fill of its product, as `keepTarget`), the fill of its product (`firstFill`), the
 * unit it is bought in where every need converts (K11), the first pantry item by id with an amount in mass, volume or a count unit with a weight, else the first
 * ingredient. Changing it changes the key of the line (Falle „Rechenfamilie bestimmt den Schlüssel“).
 */
export function calcFamily(
  foodId: string,
  units: readonly (UnitCode | undefined)[],
  ctx: { food?: Food | undefined; pantry: readonly PantryItem[]; products: readonly Product[] },
): string {
  const keepUnit = ctx.food?.keep?.unit;
  if (keepUnit !== undefined) {
    const fill = isPackUnit(keepUnit)
      ? productForUnit(foodId, keepUnit, ctx.products)?.pack
      : undefined;
    return familyOf(fill?.unit ?? keepUnit);
  }
  const fill = firstFill(foodId, ctx.products);
  if (fill !== undefined) return familyOf(fill.unit);
  // The unit the food is bought in, where every need with an amount converts into it (P57, ADR-073).
  const measures = measuresOf(ctx.food);
  const buy = measures.buy;
  const counted = units.filter((unit): unit is UnitCode => unit !== undefined);
  if (
    buy !== undefined &&
    counted.length > 0 &&
    counted.every((unit) => convertFor(1, unit, buy, measures) !== undefined)
  ) {
    return familyOf(buy);
  }
  const stocked = ctx.pantry
    .map((item) => ({ item, unit: stockUnitOf(item, measures) }))
    .filter(
      ({ item, unit }) =>
        item.foodId === foodId &&
        item.amount !== undefined &&
        unit !== undefined &&
        leadsFamily(unit),
    )
    .sort((a, b) => compareText(a.item.id, b.item.id));
  const first = stocked[0];
  if (first !== undefined) return familyOf(first.unit);
  return familyOf(units[0]);
}

/** The unit a family sums in: g, ml, the count unit that names it, or none. */
export function familyUnit(family: string): UnitCode | undefined {
  const named = (UNIT_CODES as readonly string[]).includes(family)
    ? (family as UnitCode)
    : undefined;
  return baseUnitOf(family, named);
}

/** The sum of one line while the list is built; the amount in the base unit for mass and volume. */
export interface Group {
  key: string;
  name: string;
  foodId: string | undefined;
  family: string;
  unit: UnitCode | undefined;
  /** In the base unit for mass and volume, else in `unit`; undefined while no ingredient had an amount. */
  amount: number | undefined;
  recipeIds: Set<string>;
  /** Refills a minimum stock (V10). */
  keep: boolean;
  /** Set for the line of a food with a minimum in that family (V10). */
  target?: KeepTarget;
}

function newGroup(food: Food, unit: UnitCode | undefined, amount: number | undefined): Group {
  const family = familyOf(unit);
  return {
    key: `${food.id}|${family}`,
    name: food.name,
    foodId: food.id,
    family,
    unit,
    amount,
    recipeIds: new Set(),
    keep: false,
  };
}

/**
 * Adds the minimum stock to the groups of the recipes and returns the groups that drop. Without a
 * minimum: any item drops the food's lines, none adds a line (one pack of a product with fill); with a
 * minimum: the line of its family gets the target, a missing line comes without recipes.
 */
export function addKeep(
  groups: Map<string, Group>,
  foods: readonly Food[],
  pantry: readonly PantryItem[],
  products: readonly Product[],
): Set<Group> {
  const drop = new Set<Group>();
  for (const food of foods) {
    if (food.keep === undefined) continue;
    const target = keepTarget(food, pantry, products);
    if (target === undefined) {
      const ofFood = [...groups.values()].filter((group) => group.foodId === food.id);
      if (keptItems(food.id, pantry).length > 0) for (const group of ofFood) drop.add(group);
      else if (ofFood.length > 0) for (const group of ofFood) group.keep = true;
      else {
        const fill = firstFill(food.id, products);
        const group = newGroup(food, fill?.unit, fill && toBase(fill.amount, fill.unit));
        group.keep = true;
        groups.set(group.key, group);
      }
      continue;
    }
    const key = `${food.id}|${target.family}`;
    const group = groups.get(key) ?? newGroup(food, target.unit, undefined);
    group.target = target;
    groups.set(key, group);
  }
  return drop;
}

/** The need of a line with a minimum (`keepNeed`); stock of another family or without amount marks `inPantry`. */
export function applyKeep(
  group: Group,
  pantry: readonly PantryItem[],
): { drop: boolean; inPantry: boolean } {
  const { target } = group;
  if (target === undefined || group.foodId === undefined) return { drop: false, inPantry: false };
  const need = keepNeed(group.amount ?? 0, target);
  group.amount = need;
  if (target.min - target.closed > 1e-9) group.keep = true;
  const inPantry = keptItems(group.foodId, pantry).some(
    (item) => item.amount === undefined || familyOf(item.unit) !== target.family,
  );
  return { drop: need <= 1e-9, inPantry };
}

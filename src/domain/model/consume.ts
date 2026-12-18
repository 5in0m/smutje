// Pure rules for „Verbraucht“ and „Weggeworfen“ at a pantry item, and for the leftover „Gekocht“ keeps (V9, ADR-011).
import type { Finding } from './result.ts';
import { stockUnitOf } from '../ingredients/unit-of.ts';
import { convertFor } from './measure.ts';
import { stockView, type StockView } from './package.ts';
import type { FoodMeasures, PantryItem, Product, Recipe, Settings } from './schema.ts';
import { convert, type UnitCode } from './units.ts';
import { addDays } from './week.ts';

export type ConsumeChoice =
  | { kind: 'all' }
  | { kind: 'packs'; n: number }
  | { kind: 'fraction'; left: 0.25 | 0.5 | 0.75 }
  | { kind: 'left'; amount: number; unit: UnitCode };

/** An amount with its unit, or portions (a leftover); empty for an item without any quantity. */
export interface Quantity {
  amount?: number;
  unit?: UnitCode;
  portions?: number;
}

export type ConsumeResult =
  { ok: true; left?: Quantity; gone: Quantity } | { ok: false; findings: Finding[] };

const round2 = (value: number): number => Math.round(value * 100) / 100;
const fail = (code: string): ConsumeResult => ({
  ok: false,
  findings: [{ level: 'error', path: 'choice', code }],
});

function withUnit(amount: number, unit: UnitCode | undefined): Quantity {
  return unit === undefined ? { amount } : { amount, unit };
}

function wholeOf(item: PantryItem): Quantity {
  if (item.leftover !== undefined) return { portions: item.leftover.portions };
  return item.amount === undefined ? {} : withUnit(item.amount, item.unit);
}

/**
 * What stays and what goes when part of an item is used up. `all` leaves nothing; a fraction or an
 * amount „left“ keeps the rest in the unit of the item. A leftover counts in portions (rounded
 * down, a result of 0 means `all`); an item without a quantity only knows `all`. An amount „left“
 * in another unit converts over the food's measures (ADR-057). With the product
 * of the item (ADR-048): `packs` takes whole packs, a fraction counts for the open pack.
 */
export function consumeAmount(
  item: PantryItem,
  choice: ConsumeChoice,
  product?: Product,
  measures: FoodMeasures = {},
): ConsumeResult {
  const whole = wholeOf(item);
  if (choice.kind === 'all') return { ok: true, gone: whole };
  if (whole.portions !== undefined) {
    if (choice.kind !== 'fraction') return fail('unit-family');
    const left = Math.floor(whole.portions * choice.left);
    if (left < 1) return { ok: true, gone: whole };
    return { ok: true, left: { portions: left }, gone: { portions: whole.portions - left } };
  }
  if (whole.amount === undefined) return fail('no-amount');
  const view = choice.kind === 'left' ? undefined : stockView(item, product);
  if (choice.kind === 'packs') return consumePacks(whole.amount, item, choice.n, view);
  if (choice.kind === 'fraction' && view !== undefined) {
    return consumeFraction(whole.amount, item, choice.left, view);
  }
  if (choice.kind === 'fraction') {
    const left = round2(whole.amount * choice.left);
    if (left <= 0) return { ok: true, gone: whole };
    return {
      ok: true,
      left: withUnit(left, item.unit),
      gone: withUnit(round2(whole.amount - left), item.unit),
    };
  }
  if (!(choice.amount > 0)) return fail('amount');
  const left = convertFor(choice.amount, choice.unit, stockUnitOf(item, measures), measures);
  if (left === undefined) return fail('unit-family');
  if (left > whole.amount) return fail('too-much');
  const rounded = round2(left);
  if (rounded >= whole.amount) return fail('nothing-taken');
  return {
    ok: true,
    left: withUnit(rounded, item.unit),
    gone: withUnit(round2(whole.amount - rounded), item.unit),
  };
}

function consumePacks(
  total: number,
  item: PantryItem,
  n: number,
  view: StockView | undefined,
): ConsumeResult {
  if (view === undefined || !Number.isInteger(n) || n < 1) return fail('unit-family');
  const size = view.kind === 'count' ? 1 : convert(view.fill.amount, view.fill.unit, view.unit);
  if (size === undefined) return fail('unit-family');
  const gone = n * size;
  if (gone > total + 1e-9) return fail('too-much');
  if (gone >= total - 1e-9) return { ok: true, gone: withUnit(total, item.unit) };
  return {
    ok: true,
    left: withUnit(round2(total - gone), item.unit),
    gone: withUnit(round2(gone), item.unit),
  };
}

/** A fraction of the open pack (of one whole pack when all are closed); a count stock rounds down to whole packs. */
function consumeFraction(
  total: number,
  item: PantryItem,
  fraction: number,
  view: StockView,
): ConsumeResult {
  let left: number;
  if (view.kind === 'count') left = Math.floor(total * fraction);
  else {
    const size = convert(view.fill.amount, view.fill.unit, view.unit) ?? 0;
    const closed = view.open > 0 ? view.packs : view.packs - 1;
    left = round2(Math.max(closed, 0) * size + size * fraction);
  }
  if (left > total + 1e-9) return fail('too-much');
  if (left <= 0) return { ok: true, gone: withUnit(total, item.unit) };
  if (left >= total - 1e-9) return fail('nothing-taken');
  return {
    ok: true,
    left: withUnit(left, item.unit),
    gone: withUnit(round2(total - left), item.unit),
  };
}

/** The pantry item „Gekocht“ makes from what is left of a meal; the fridge, or the first place. */
export function leftoverItem(
  recipe: Recipe,
  portions: number,
  today: string,
  settings: Settings,
): Omit<PantryItem, 'id'> {
  const place =
    settings.locations.find((location) => location.id === 'kuehlschrank') ?? settings.locations[0];
  return {
    name: `Rest von ${recipe.title}`.slice(0, 200),
    locationId: place?.id ?? 'kuehlschrank',
    bestBefore: addDays(today, settings.leftoverDays),
    leftover: { recipeId: recipe.id, portions },
  };
}

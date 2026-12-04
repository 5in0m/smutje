// Products: current price, price trend, price history, packs for a need and stock in packs, money as text,
// products still to assign (ADR-012).
import { MAX_PRICES, type Pack, type PriceEntry, type Product } from './schema.ts';
import { convert, type UnitCode } from './units.ts';

export type PriceDirection = 'up' | 'down' | 'same' | 'none';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const round2 = (value: number): number => Math.round(value * 100) / 100;

/** The last entry of the history, in cents. */
export function currentPrice(p: Product): number | undefined {
  return p.prices.at(-1)?.cents;
}

/** Compares the last with the one before; `since` is the time of the last; one entry or none → `none`. */
export function priceTrend(p: Product): {
  direction: PriceDirection;
  since?: string;
  diffCents?: number;
} {
  const last = p.prices.at(-1);
  const before = p.prices.at(-2);
  if (last === undefined || before === undefined) return { direction: 'none' };
  const diffCents = last.cents - before.cents;
  const direction = diffCents > 0 ? 'up' : diffCents < 0 ? 'down' : 'same';
  return { direction, since: last.at, diffCents };
}

/** Appends the entry; the same amount as the last leaves the product unchanged; past 200 the oldest drops out. */
export function addPrice(p: Product, entry: PriceEntry): Product {
  if (currentPrice(p) === entry.cents) return p;
  return { ...p, prices: [...p.prices, entry].slice(-MAX_PRICES) };
}

/** The pack in the unit of `unit`: mass and volume convert within their family, count units only to themselves. */
function packIn(unit: UnitCode | undefined, pack: Pack | undefined): number | undefined {
  if (unit === undefined || pack === undefined) return undefined;
  return convert(pack.amount, pack.unit, unit);
}

/**
 * Packs for a need; only the same family or the same count unit, else `undefined`.
 * `leftover` is in the unit of the need, rounded to 2 places.
 */
export function packsFor(
  need: { amount: number; unit: UnitCode | undefined },
  pack: Pack | undefined,
): { packs: number; leftover: number } | undefined {
  const size = packIn(need.unit, pack);
  if (size === undefined) return undefined;
  const packs = Math.max(Math.ceil(need.amount / size - 1e-9), need.amount > 0 ? 1 : 0);
  return { packs, leftover: round2(packs * size - need.amount) };
}

/** Whole packs in a stock, rounded down; `rest` is in the unit of the stock, rounded to 2 places. */
export function stockInPacks(
  amount: number,
  unit: UnitCode | undefined,
  pack: Pack | undefined,
): { packs: number; rest: number } | undefined {
  const size = packIn(unit, pack);
  if (size === undefined) return undefined;
  const packs = Math.floor(amount / size + 1e-9);
  return { packs, rest: round2(amount - packs * size) };
}

/** German money format, e.g. „1,99 €“ (with a no-break space). */
export function formatCents(cents: number, currency: string): string {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(cents / 100);
}

/** A product without a food is missing from the shopping list and suggestions (V5). */
export function needsFood(p: Product): boolean {
  return p.foodId === undefined;
}

/** Pantry items and purchases of this product that have no food take the product's food (V14). */
export function withFoodOfProduct<
  T extends { productId?: string | undefined; foodId?: string | undefined },
>(rows: readonly T[], product: Product): T[] {
  if (product.foodId === undefined) return [];
  return rows
    .filter((r) => r.productId === product.id && r.foodId === undefined)
    .map((r) => ({ ...r, foodId: product.foodId }));
}

/** The products still to assign, by name (de), then id. */
export function sortToAssign(list: readonly Product[]): Product[] {
  return list
    .filter(needsFood)
    .sort((a, b) => a.name.localeCompare(b.name, 'de') || compareText(a.id, b.id));
}

/** A product without a fill: its stock counts only in packs (K4). */
export function needsFill(p: Product): boolean {
  return p.pack === undefined;
}

/** The products still without a fill, by name (de), then id. */
export function sortToFill(list: readonly Product[]): Product[] {
  return list
    .filter(needsFill)
    .sort((a, b) => a.name.localeCompare(b.name, 'de') || compareText(a.id, b.id));
}

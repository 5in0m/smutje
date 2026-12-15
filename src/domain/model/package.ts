// Pack unit and fill of a product: stock in packs with an open one, base price, restating counted stock in the fill,
// large units for display, ingredient amounts in the fill (ADR-048).
import { currentPrice, stockInPacks } from './product.ts';
import type { Pack, PantryItem, Product } from './schema.ts';
import { countUnitOf, toBase, unitFamily, type PackUnit, type UnitCode } from './units.ts';

const round2 = (value: number): number => Math.round(value * 100) / 100;
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function packUnitOf(p: Pick<Product, 'packUnit'>): PackUnit {
  return p.packUnit ?? 'packung';
}

export type StockView =
  | { kind: 'fill'; packs: number; open: number; unit: UnitCode; fill: Pack } // packs whole, open in `unit` (unit of the item)
  | { kind: 'count'; packs: number }; // product without fill, counted stock

/** How a pantry item of a product reads in packs; undefined when it does not fit (other unit, no amount, no product). */
export function stockView(
  item: Pick<PantryItem, 'amount' | 'unit'>,
  product: Product | undefined,
): StockView | undefined {
  if (item.amount === undefined || product === undefined) return undefined;
  const fill = product.pack;
  if (fill !== undefined) {
    const inPacks = stockInPacks(item.amount, item.unit, fill);
    if (inPacks === undefined || item.unit === undefined) return undefined;
    return { kind: 'fill', packs: inPacks.packs, open: inPacks.rest, unit: item.unit, fill };
  }
  if (item.unit === countUnitOf(packUnitOf(product))) return { kind: 'count', packs: item.amount };
  return undefined;
}

/** Price per kg, per l or per count unit of the fill, in whole cents (`Math.round`); undefined without pack or price. */
export function basePrice(p: Product): { cents: number; per: 'kg' | 'l' | UnitCode } | undefined {
  const cents = currentPrice(p);
  const fill = p.pack;
  if (cents === undefined || fill === undefined) return undefined;
  const family = unitFamily(fill.unit);
  if (family === 'count') return { cents: Math.round(cents / fill.amount), per: fill.unit };
  return {
    cents: Math.round((cents * 1000) / toBase(fill.amount, fill.unit)),
    per: family === 'mass' ? 'kg' : 'l',
  };
}

/**
 * A pantry item of a product with fill, counted in packs, restated in the fill (1 flasche → 500 ml); counted in
 * packs means the count unit of the product or `packung`. Any other item comes back unchanged (ADR-048, ADR-071).
 */
export function itemInFill<T extends Omit<PantryItem, 'id'>>(
  item: T,
  product: Product | undefined,
): T {
  if (product === undefined || item.productId !== product.id) return item;
  const fill = product.pack;
  if (fill === undefined || item.amount === undefined || item.unit === undefined) return item;
  if (item.leftover !== undefined || item.unit === fill.unit) return item;
  if (item.unit !== countUnitOf(packUnitOf(product)) && item.unit !== 'packung') return item;
  return { ...item, amount: Math.round(item.amount * fill.amount * 100) / 100, unit: fill.unit };
}

/** The pantry items of this product counted in packs (the count unit of the pack unit or `packung`), restated in the fill. */
export function restateToFill(items: readonly PantryItem[], product: Product): PantryItem[] {
  return items
    .filter((item) => item.productId === product.id)
    .map((item) => ({ before: item, after: itemInFill(item, product) }))
    .filter(({ before, after }) => after !== before)
    .map(({ after }) => after);
}

/** g ≥ 1000 → kg, ml ≥ 1000 → l (2 places), else unchanged. Only for display. */
export function largeUnit(amount: number, unit: UnitCode): { amount: number; unit: UnitCode } {
  if (unit === 'g' && amount >= 1000) return { amount: round2(amount / 1000), unit: 'kg' };
  if (unit === 'ml' && amount >= 1000) return { amount: round2(amount / 1000), unit: 'l' };
  return { amount, unit };
}

/** The product of the food whose count unit is `unit` and that has a fill; newest price first, then name (de), then id. */
export function productForUnit(
  foodId: string,
  unit: UnitCode,
  products: readonly Product[],
): Product | undefined {
  let best: { product: Product; at: string } | undefined;
  for (const product of products) {
    const fill = product.pack;
    if (product.foodId !== foodId || fill === undefined || fill.unit === unit) continue;
    if (countUnitOf(packUnitOf(product)) !== unit) continue;
    const at = product.prices.at(-1)?.at ?? '';
    const better =
      best === undefined ||
      at > best.at ||
      (at === best.at &&
        (product.name.localeCompare(best.product.name, 'de') ||
          compareText(product.id, best.product.id)) < 0);
    if (better) best = { product, at };
  }
  return best?.product;
}

/** An ingredient amount in the fill of `productForUnit` (1 flasche → 750 ml); unchanged when none fits or the unit is mass or volume. */
export function inFill(
  need: { foodId?: string | undefined; amount: number; unit?: UnitCode | undefined },
  products: readonly Product[],
): { amount: number; unit?: UnitCode } {
  const { foodId, amount, unit } = need;
  const same = unit === undefined ? { amount } : { amount, unit };
  if (foodId === undefined || unit === undefined || unitFamily(unit) !== 'count') return same;
  const fill = productForUnit(foodId, unit, products)?.pack;
  if (fill === undefined) return same;
  return { amount: amount * fill.amount, unit: fill.unit };
}

/** A pantry item of a product without fill counted in packs: present, but never compared or taken. */
export function isCountOnly(item: PantryItem, products: ReadonlyMap<string, Product>): boolean {
  const product = item.productId === undefined ? undefined : products.get(item.productId);
  if (product === undefined || product.pack !== undefined) return false;
  return item.unit === countUnitOf(packUnitOf(product));
}

// The product of a shopping line: which product fits a need and how many packs, the product fields of a line;
// a product without fill fits a need in its count unit; packs by the fields of a line (E22) (ADR-012, ADR-048, ADR-075).
import { countUnitOf } from './units.ts';
import { packUnitOf } from './package.ts';
import { currentPrice, packsFor } from './product.ts';
import type { Pack, Product, ShoppingLine } from './schema.ts';
import type { PackUnit, UnitCode } from './units.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Packs for a need by the product fields of a line (E22): by the fill, else whole packs in the count unit. */
export function packsOfFields(
  need: { amount: number; unit: UnitCode | undefined },
  fields: { pack?: Pack | undefined; packUnit?: PackUnit | undefined },
): number | undefined {
  if (fields.pack !== undefined) return packsFor(need, fields.pack)?.packs;
  if (need.unit !== countUnitOf(fields.packUnit ?? 'packung')) return undefined;
  return Math.max(Math.ceil(need.amount - 1e-9), need.amount > 0 ? 1 : 0);
}

/** Packs of the product for a need: by its fill, else whole packs when the need is in its count unit. */
export function packsOfProduct(
  need: { amount: number; unit: UnitCode | undefined },
  product: Product,
): number | undefined {
  return packsOfFields(need, { pack: product.pack, packUnit: packUnitOf(product) });
}

/**
 * The product of the food that fits the need; one whose fill fits goes before one without fill,
 * then the newest price entry, then name (de), then id.
 */
export function pickProduct(
  foodId: string,
  need: { amount: number; unit: UnitCode | undefined },
  products: readonly Product[],
): { product: Product; packs: number } | undefined {
  let best: { product: Product; packs: number; rank: string } | undefined;
  for (const product of products) {
    if (product.foodId !== foodId) continue;
    const packs = packsOfProduct(need, product);
    if (packs === undefined) continue;
    const rank = `${product.pack === undefined ? '0' : '1'}|${product.prices.at(-1)?.at ?? ''}`;
    const better =
      best === undefined ||
      rank > best.rank ||
      (rank === best.rank &&
        (product.name.localeCompare(best.product.name, 'de') ||
          compareText(product.id, best.product.id)) < 0);
    if (better) best = { product, packs, rank };
  }
  return best;
}

/** The product fields of a line; `packs` and the pack unit only when the product fits the need. */
export function productFields(
  product: Product,
  packs: number | undefined,
): Pick<
  ShoppingLine,
  'productId' | 'productName' | 'pack' | 'packs' | 'packUnit' | 'unitPriceCents'
> {
  const price = currentPrice(product);
  return {
    productId: product.id,
    productName: product.name,
    ...(packs === undefined || product.pack === undefined ? {} : { pack: product.pack }),
    ...(packs === undefined ? {} : { packs }),
    ...(packs === undefined || product.packUnit === undefined
      ? {}
      : { packUnit: product.packUnit }),
    ...(price === undefined ? {} : { unitPriceCents: price }),
  };
}

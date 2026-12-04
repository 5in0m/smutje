// Stock-in: a list of scanned lines from a device becomes new products, purchases and pantry items, idempotent over the
// event id; a line can give its code to an existing product (ADR-012, ADR-026, ADR-028).
import { locationFor } from './pantry.ts';
import { packUnitOf } from './package.ts';
import { currentPrice } from './product.ts';
import type { BasketLine } from './basket.ts';
import {
  MAX_EANS,
  type Food,
  type PantryItem,
  type Product,
  type Purchase,
  type Settings,
} from './schema.ts';
import { countUnitOf } from './units.ts';

type NewPantryItem = Omit<PantryItem, 'id'>;

/** The product of a line: the named one, one with the code, one made earlier in this batch, or a new one. */
function productOf(
  line: BasketLine,
  known: Product[],
  newProductIds: ReadonlyMap<string, string>,
): { product?: Product; created?: Product } {
  const byId =
    line.productId === undefined ? undefined : known.find((p) => p.id === line.productId);
  if (byId !== undefined) return { product: byId };
  const code = line.newProduct?.code ?? line.code;
  const byCode = code === undefined ? undefined : known.find((p) => p.eans.includes(code));
  if (byCode !== undefined) return { product: byCode };
  if (line.newProduct === undefined) return {};
  const created: Product = {
    id: newProductIds.get(line.eventId) ?? line.eventId,
    name: line.newProduct.name ?? code ?? line.name,
    eans: code === undefined ? [] : [code],
    prices: [],
    ...(line.foodId === undefined ? {} : { foodId: line.foodId }),
    ...(line.newProduct.packUnit === undefined ? {} : { packUnit: line.newProduct.packUnit }),
    ...(line.newProduct.pack === undefined ? {} : { pack: line.newProduct.pack }),
  };
  return { product: created, created };
}

/**
 * A line with `addCode` gives its code to its product (V5): `taken` when another product has it, the
 * product unchanged when it has the code already or 10 codes, else the product with the code appended.
 */
function withCode(
  line: BasketLine,
  product: Product,
  known: readonly Product[],
): Product | 'taken' {
  const code = line.code;
  if (line.addCode !== true || code === undefined || product.eans.includes(code)) return product;
  if (known.some((p) => p.id !== product.id && p.eans.includes(code))) return 'taken';
  if (product.eans.length >= MAX_EANS) return product;
  return { ...product, eans: [...product.eans, code] };
}

/**
 * Amount and unit: whole packs in the unit of the pack, else those of the line, else packs counted in
 * the count unit of the product (ADR-048).
 */
function amountOf(
  line: BasketLine,
  product: Product | undefined,
): { amount?: number; unit?: PantryItem['unit']; packs?: number } {
  if (product?.pack !== undefined) {
    const packs = line.packs ?? 1;
    return {
      amount: Math.round(packs * product.pack.amount * 100) / 100,
      unit: product.pack.unit,
      packs,
    };
  }
  if (line.amount !== undefined || product === undefined) {
    return {
      ...(line.amount === undefined ? {} : { amount: line.amount }),
      ...(line.amount === undefined || line.unit === undefined ? {} : { unit: line.unit }),
      ...(line.packs === undefined ? {} : { packs: line.packs }),
    };
  }
  const packs = line.packs ?? 1;
  return { amount: packs, unit: countUnitOf(packUnitOf(product)), packs };
}

/**
 * What a list of lines books. A line whose event id is already a purchase drops out. Two lines with
 * the same unknown code make one product. `changed` are known products that got a code from a line,
 * `codeTaken` the event ids of lines whose code another product has. The date is the day the server took it, never the device clock.
 */
export function planStockIn(input: {
  lines: readonly BasketLine[];
  origin: 'basket' | 'stock-in';
  products: readonly Product[];
  foods: readonly Food[];
  settings: Settings;
  today: string;
  existingPurchaseIds: ReadonlySet<string>;
  newProductIds: ReadonlyMap<string, string>;
}): {
  purchases: Purchase[];
  pantryItems: NewPantryItem[];
  products: Product[];
  changed: Product[];
  codeTaken: string[];
} {
  const known = [...input.products];
  const products: Product[] = [];
  const changed = new Map<string, Product>();
  const codeTaken: string[] = [];
  const purchases: Purchase[] = [];
  const pantryItems: NewPantryItem[] = [];
  for (const line of input.lines) {
    if (input.existingPurchaseIds.has(line.eventId)) continue;
    const found = productOf(line, known, input.newProductIds);
    if (found.created !== undefined) {
      known.push(found.created);
      products.push(found.created);
    }
    let product = found.product;
    const coded = product === undefined ? undefined : withCode(line, product, known);
    if (coded === 'taken') codeTaken.push(line.eventId);
    else if (coded !== undefined && coded !== product) {
      const replace = (list: Product[]): void => {
        const at = list.findIndex((p) => p.id === coded.id);
        if (at >= 0) list[at] = coded;
      };
      replace(known);
      if (products.some((p) => p.id === coded.id)) replace(products);
      else changed.set(coded.id, coded);
      product = coded;
    }
    const foodId = product?.foodId ?? line.foodId;
    const food = input.foods.find((f) => f.id === foodId);
    const { amount, unit, packs } = amountOf(line, product);
    const price = product === undefined ? undefined : currentPrice(product);
    const name = product?.name ?? line.name;
    const shared = {
      name,
      ...(foodId === undefined ? {} : { foodId }),
      ...(product === undefined ? {} : { productId: product.id }),
    };
    purchases.push({
      id: line.eventId,
      date: input.today,
      ...shared,
      amount: amount ?? 1,
      ...(amount === undefined || unit === undefined ? {} : { unit }),
      ...(packs === undefined ? {} : { packs }),
      ...(packs === undefined || price === undefined ? {} : { totalCents: packs * price }),
      origin: input.origin,
    });
    pantryItems.push({
      ...shared,
      ...(amount === undefined ? {} : { amount }),
      ...(amount === undefined || unit === undefined ? {} : { unit }),
      locationId: line.locationId ?? locationFor(food, input.settings.locations),
      ...(line.bestBefore === undefined ? {} : { bestBefore: line.bestBefore }),
    });
  }
  return { purchases, pantryItems, products, changed: [...changed.values()], codeTaken };
}

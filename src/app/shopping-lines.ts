// Changes to single lines of the shopping list: add a line (free or with a chosen food or product), set or remove the product (ADR-012, ADR-013, ADR-043).
import { buildFoodIndex, matchFood } from '../domain/foods/match.ts';
import type { Finding } from '../domain/model/result.ts';
import { MAX_LINES, type ShoppingLine } from '../domain/model/schema.ts';
import { lineKey, productFields, sortLines } from '../domain/model/shopping.ts';
import { packsOfProduct } from '../domain/model/shopping-product.ts';
import type { UnitCode } from '../domain/model/units.ts';
import type { DocumentStore } from '../domain/ports.ts';
import type { CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { getProduct } from './products.ts';
import { currentById, invalid, writeList } from './shopping.ts';

/**
 * A line typed by hand. With a chosen product: its food and one pack; with a chosen food: that one;
 * else the fixed matching rules, so that it sorts into its aisle. The name stays as typed (E6).
 * Without `version` (written down without network, ADR-043) it goes onto the current version, and a
 * line with the same key counts as added: nothing is written. A `key` from the device is not used;
 * the computed one counts.
 */
export function addShoppingLine(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: {
    version?: number | undefined;
    key?: string | undefined;
    name: string;
    amount?: number | undefined;
    unit?: UnitCode | undefined;
    foodId?: string | undefined;
    productId?: string | undefined;
  },
): CommandResult<{ version: number; tx: number }> {
  const current = currentById(store, id);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  const foods = listFoods(store).foods.map((entry) => entry.food);
  const product =
    input.productId === undefined ? undefined : getProduct(store, input.productId)?.product;
  if (input.productId !== undefined && product === undefined) {
    return invalid('productId', 'unknown-product');
  }
  if (
    product === undefined &&
    input.foodId !== undefined &&
    !foods.some((food) => food.id === input.foodId)
  ) {
    return invalid('foodId', 'unknown-food');
  }
  const foodId =
    product !== undefined
      ? product.foodId
      : (input.foodId ?? matchFood(input.name, buildFoodIndex(foods)));
  const name = input.name.trim();
  const key = lineKey({
    name,
    ...(foodId === undefined ? {} : { foodId }),
    ...(input.unit === undefined ? {} : { unit: input.unit }),
  });
  const { list } = current;
  if (list.lines.some((line) => line.key === key)) {
    if (input.version !== undefined) return invalid('name', 'duplicate-line');
    return { ok: true, value: { version: current.version, tx: store.lastSeq() } };
  }
  if (list.lines.length >= MAX_LINES) return invalid('lines', 'too-many-lines');
  const line: ShoppingLine = {
    key,
    name,
    ...(foodId === undefined ? {} : { foodId }),
    ...(input.amount === undefined ? {} : { amount: input.amount }),
    ...(input.unit === undefined ? {} : { unit: input.unit }),
    ...(product === undefined ? {} : productFields(product, 1)),
    aisle: foods.find((food) => food.id === foodId)?.aisle ?? 'sonstiges',
    inPantry: false,
    manual: true,
    recipeIds: [],
    addedAt: ctx.now,
  };
  const lines = sortLines([...list.lines, line]);
  const version = input.version ?? current.version;
  return writeList(store, ctx, 'shopping.add-line', { ...list, lines }, version);
}

/** The line without its product fields. */
function withoutProduct(line: ShoppingLine): ShoppingLine {
  const bare = { ...line };
  delete bare.productId;
  delete bare.productName;
  delete bare.pack;
  delete bare.packs;
  delete bare.packUnit;
  delete bare.unitPriceCents;
  return bare;
}

/** Sets or removes the product of a line; packs only when the pack fits the amount of the line. */
export function setShoppingLineProduct(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: { version: number; key: string; productId: string | null },
): CommandResult<{ version: number; tx: number }> {
  const current = currentById(store, id);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  const { list } = current;
  const line = list.lines.find((candidate) => candidate.key === input.key);
  const findings: Finding[] = [];
  if (line === undefined) findings.push({ level: 'error', path: 'key', code: 'unknown-line' });
  const product =
    input.productId === null ? undefined : getProduct(store, input.productId)?.product;
  if (input.productId !== null && product === undefined) {
    findings.push({ level: 'error', path: 'productId', code: 'unknown-product' });
  }
  if (line === undefined || findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const bare = withoutProduct(line);
  let next: ShoppingLine = bare;
  if (product !== undefined) {
    const packs =
      line.amount === undefined
        ? undefined
        : packsOfProduct({ amount: line.amount, unit: line.unit }, product);
    next = { ...bare, ...productFields(product, packs) };
  }
  const lines = list.lines.map((candidate) => (candidate.key === input.key ? next : candidate));
  return writeList(store, ctx, 'shopping.set-product', { ...list, lines }, input.version);
}

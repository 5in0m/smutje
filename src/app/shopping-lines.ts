// Changes to single lines of the shopping list: add a line (free or with a chosen food or product), set or remove the product, remove an own line (E15), set the amount of an open line later (E17, E22) (ADR-012, ADR-013, ADR-043, ADR-075).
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
import {
  currentById,
  deleteEvent,
  invalid,
  listEvents,
  statusByKey,
  writeList,
} from './shopping.ts';

/**
 * A line typed by hand. With a chosen product: its food and the packs for the amount, else one pack;
 * with a chosen food: that one;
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
  const packs =
    product !== undefined && input.amount !== undefined
      ? (packsOfProduct({ amount: input.amount, unit: input.unit }, product) ?? 1)
      : 1;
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
    ...(product === undefined ? {} : productFields(product, packs)),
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

/**
 * Removes a line typed by hand together with its events (E15). Lines from the plan or the minimum
 * would come back with „Mit Plan abgleichen“ and stay; a bought line or one in conflict stays too.
 */
export function removeShoppingLine(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: { version: number; key: string },
): CommandResult<{ version: number; tx: number }> {
  const current = currentById(store, id);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  const { list } = current;
  const line = list.lines.find((candidate) => candidate.key === input.key);
  if (line === undefined) return invalid('key', 'unknown-line');
  if (!line.manual) return invalid('key', 'not-manual');
  const events = listEvents(store, id);
  const status = statusByKey(events.map((entry) => entry.event)).get(input.key) ?? 'planned';
  if (status === 'bought' || status === 'conflict' || status === 'discarded') {
    return invalid('key', 'line-done');
  }
  const lines = list.lines.filter((candidate) => candidate.key !== input.key);
  const dropped = events.filter((entry) => entry.event.key === input.key).map(deleteEvent);
  return writeList(store, ctx, 'shopping.remove-line', { ...list, lines }, input.version, dropped);
}

/** The line with amount and unit set or, with `null`, removed. */
function withAmount(
  line: ShoppingLine,
  amount: number | null,
  unit: UnitCode | null,
): ShoppingLine {
  const next = { ...line };
  delete next.amount;
  delete next.unit;
  return {
    ...next,
    ...(amount === null ? {} : { amount }),
    ...(unit === null ? {} : { unit }),
  };
}

const sameAmount = (
  a: { amount?: number | undefined; unit?: UnitCode | undefined },
  b: { amount?: number | undefined; unit?: UnitCode | undefined },
): boolean => a.amount === b.amount && a.unit === b.unit;

/**
 * Sets or removes the amount of an open line (E17, E22): status planned or not-bought. An own line
 * moves to the key of the new unit, its old events go; a line from plan or minimum keeps its key and
 * its events and remembers the plan amount (`planAmount`, ADR-075) until the amount equals it again.
 * With a product the packs follow the amount.
 */
export function setShoppingLineAmount(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: { version: number; key: string; amount: number | null; unit: UnitCode | null },
): CommandResult<{ version: number; tx: number }> {
  const current = currentById(store, id);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  const { list } = current;
  const line = list.lines.find((candidate) => candidate.key === input.key);
  if (line === undefined) return invalid('key', 'unknown-line');
  const events = listEvents(store, id);
  const status = statusByKey(events.map((entry) => entry.event)).get(input.key) ?? 'planned';
  if (status !== 'planned' && status !== 'not-bought') return invalid('key', 'line-done');
  if (input.amount === null && input.unit !== null) {
    return invalid('amount', 'unit-without-amount');
  }
  let next = withAmount(line, input.amount, input.unit);
  const product = line.productId === undefined ? undefined : getProduct(store, line.productId);
  if (product !== undefined) {
    const packs =
      input.amount === null
        ? 1
        : (packsOfProduct({ amount: input.amount, unit: next.unit }, product.product) ?? 1);
    next = { ...withoutProduct(next), ...productFields(product.product, packs) };
  }
  let newKey = line.key;
  if (line.manual) {
    newKey = lineKey({ name: line.name, foodId: line.foodId, unit: next.unit });
    if (newKey !== line.key && list.lines.some((candidate) => candidate.key === newKey)) {
      return invalid('amount', 'duplicate-line');
    }
  } else {
    const plan = line.planAmount ?? {
      ...(line.amount === undefined ? {} : { amount: line.amount }),
      ...(line.unit === undefined ? {} : { unit: line.unit }),
    };
    if (sameAmount(next, plan)) delete next.planAmount;
    else next = { ...next, planAmount: plan };
  }
  next = { ...next, key: newKey };
  const dropped =
    newKey === line.key
      ? []
      : events.filter((entry) => entry.event.key === line.key).map(deleteEvent);
  const lines = sortLines(list.lines.map((candidate) => (candidate === line ? next : candidate)));
  return writeList(store, ctx, 'shopping.set-amount', { ...list, lines }, input.version, dropped);
}

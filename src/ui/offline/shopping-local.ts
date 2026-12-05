// The shopping list on the device: status per line from the server's events and the unsent ones, lines written down without network, new events, taking back (ADR-013, ADR-017, ADR-043).
// Ticking off and writing down work without network; both wait in `pending` until they are sent (shopping-send.ts, shopping-add-send.ts).
import { mappedFood } from '../../domain/foods/suggest.ts';
import {
  deviceEventSchema,
  pendingAddSchema,
  shoppingSnapshotResponse,
  type DeviceEvent,
  type PendingAdd,
  type ShoppingSnapshot,
} from '../../domain/contract/shopping.ts';
import type {
  Food,
  LineStatus,
  Product,
  ShoppingEvent,
  ShoppingLine,
} from '../../domain/model/schema.ts';
import type { UnitCode } from '../../domain/model/units.ts';
import { canTransition, lineKey, lineState, productFields } from '../../domain/model/shopping.ts';
import { packsOfProduct } from '../../domain/model/shopping-product.ts';
import { plannedStoreId } from '../../domain/model/stores.ts';
import { byCreatedAt, type LocalStore, type PendingChange } from '../local/store.ts';
import type { DeviceState } from './device.ts';

export interface LineView {
  line: ShoppingLine;
  status: LineStatus | 'conflict';
  /** One head, or several in a conflict; none while the line is planned without events. */
  heads: ShoppingEvent[];
  /** The line has events on this device that the server has not confirmed yet. */
  unsent: boolean;
  /** The store the line was planned at with „Anderswo planen“; `null` = „Kein Laden“ (ADR-014, ADR-063). */
  storeId?: string | null;
}

export interface Clock {
  newId: () => string;
  now: () => string;
}

/** The snapshot of the device; `undefined` before the first sync or when the copy does not fit. */
export async function readShoppingSnapshot(
  store: LocalStore,
): Promise<ShoppingSnapshot | undefined> {
  const stored = await store.readArea('shopping');
  const parsed = shoppingSnapshotResponse.safeParse(stored?.data);
  return parsed.success ? parsed.data : undefined;
}

/** The unsent status events with the id of the waiting change that holds each; other pending changes and broken ones are left out. */
export function pendingEventEntriesOf(
  pending: readonly PendingChange[],
): { pendingId: string; event: DeviceEvent }[] {
  const entries: { pendingId: string; event: DeviceEvent }[] = [];
  for (const change of pending) {
    if (change.area !== 'shopping') continue;
    const parsed = deviceEventSchema.safeParse(change.body);
    if (parsed.success) entries.push({ pendingId: change.id, event: parsed.data });
  }
  return entries;
}

/** The unsent status events, oldest first; other pending changes and broken ones are left out. */
export function pendingEventsOf(pending: readonly PendingChange[]): DeviceEvent[] {
  return pendingEventEntriesOf(pending).map((entry) => entry.event);
}

/** The lines written down without network, oldest first; other pending changes and broken ones are left out (ADR-043). */
export function pendingAddsOf(pending: readonly PendingChange[]): PendingAdd[] {
  const adds: PendingAdd[] = [];
  for (const change of [...pending].sort(byCreatedAt)) {
    if (change.area !== 'shopping') continue;
    const parsed = pendingAddSchema.safeParse(change.body);
    if (parsed.success) adds.push(parsed.data);
  }
  return adds;
}

/** What the device knows about foods and products, for the lines written down without network. */
export interface Catalog {
  foods: readonly Food[];
  products: readonly Product[];
}

/** The food a line gets on the server: the product's, the chosen one, else the matching rules (E6). */
function foodIdOf(
  add: { name: string; foodId?: string | undefined; productId?: string | undefined },
  catalog: Catalog,
): string | undefined {
  const product = catalog.products.find((entry) => entry.id === add.productId);
  if (product !== undefined) return product.foodId;
  return add.foodId ?? mappedFood(add.name, catalog.foods)?.id;
}

/** A line written down without network; its key is computed with the server's rule (ADR-043). */
export function addPendingLine(
  input: {
    listId: string;
    name: string;
    amount?: number | undefined;
    unit?: UnitCode | undefined;
    foodId?: string | undefined;
    productId?: string | undefined;
  } & Catalog,
  clock: Clock,
): PendingAdd {
  const name = input.name.trim();
  const foodId = foodIdOf(input, input);
  return {
    format: 'smutje.shopping-add',
    id: clock.newId(),
    listId: input.listId,
    key: lineKey({
      name,
      ...(foodId === undefined ? {} : { foodId }),
      ...(input.unit === undefined ? {} : { unit: input.unit }),
    }),
    name,
    ...(input.amount === undefined ? {} : { amount: input.amount }),
    ...(input.unit === undefined ? {} : { unit: input.unit }),
    ...(input.foodId === undefined ? {} : { foodId: input.foodId }),
    ...(input.productId === undefined ? {} : { productId: input.productId }),
    at: clock.now(),
  };
}

/** The pending change for a line written down; its id is the id of the add. */
export function pendingOfAdd(add: PendingAdd): PendingChange {
  return { id: add.id, area: 'shopping', createdAt: add.at, body: add };
}

/** The line a waiting add shows as, like the server would add it. */
function pendingLine(add: PendingAdd, catalog: Catalog): ShoppingLine {
  const foodId = foodIdOf(add, catalog);
  const product = catalog.products.find((entry) => entry.id === add.productId);
  const packs =
    product !== undefined && add.amount !== undefined
      ? (packsOfProduct({ amount: add.amount, unit: add.unit }, product) ?? 1)
      : 1;
  return {
    key: add.key,
    name: add.name,
    ...(foodId === undefined ? {} : { foodId }),
    ...(add.amount === undefined ? {} : { amount: add.amount }),
    ...(add.unit === undefined ? {} : { unit: add.unit }),
    ...(product === undefined ? {} : productFields(product, packs)),
    aisle: catalog.foods.find((food) => food.id === foodId)?.aisle ?? 'sonstiges',
    inPantry: false,
    manual: true,
    recipeIds: [],
    addedAt: add.at,
  };
}

/**
 * Every line of the current list with its status from the server's events and the unsent ones of
 * this list, then the lines written down on this device that the server does not have yet.
 */
export function lineView(
  snapshot: ShoppingSnapshot,
  pendingEvents: readonly DeviceEvent[],
  adds: readonly PendingAdd[] = [],
  catalog: Catalog = { foods: [], products: [] },
): LineView[] {
  const list = snapshot.list?.list;
  if (list === undefined) return [];
  const known = new Set(snapshot.events.map((event) => event.id));
  const unsent = pendingEvents.filter((event) => event.listId === list.id && !known.has(event.id));
  const keys = new Set(list.lines.map((line) => line.key));
  const waiting: ShoppingLine[] = [];
  for (const add of adds) {
    if (add.listId !== list.id || keys.has(add.key)) continue;
    keys.add(add.key);
    waiting.push(pendingLine(add, catalog));
  }
  const fresh = new Set(waiting.map((line) => line.key));
  return [...list.lines, ...waiting].map((line) => {
    const own = unsent.filter((event) => event.key === line.key);
    const events = [...snapshot.events.filter((event) => event.key === line.key), ...own];
    const state = lineState(events);
    const storeId = plannedStoreId(events, state.heads);
    return {
      line,
      status: state.status,
      heads: state.heads,
      unsent: own.length > 0 || fresh.has(line.key),
      ...(storeId === undefined ? {} : { storeId }),
    };
  });
}

/**
 * A new status event for the line, based on its only head (`null` without events); `storeId` only
 * with `planned` („Anderswo planen“, ADR-014). Throws in a conflict, which only resolving ends, and
 * for a step ADR-017 does not allow.
 */
export function nextEvent(
  view: LineView,
  listId: string,
  status: LineStatus,
  clock: Clock,
  storeId?: string | null,
): DeviceEvent {
  if (view.status === 'conflict') throw new Error('A line in conflict can only be resolved.');
  if (storeId !== undefined && status !== 'planned') {
    throw new Error('Only a planned line goes to another store.');
  }
  if (!canTransition(view.status, status, storeId !== undefined)) {
    throw new Error(`The step ${view.status} → ${status} is not allowed.`);
  }
  return {
    id: clock.newId(),
    listId,
    key: view.line.key,
    basedOn: view.heads[0]?.id ?? null,
    status,
    at: clock.now(),
    ...(storeId === undefined ? {} : { storeId }),
  };
}

/**
 * Ends a conflict: based on the chosen head, resolving the others. `again` only when both bought
 * ("Beide haben gekauft"); without it, two `bought` heads count once ("Nur einmal").
 */
export function resolveEvent(
  view: LineView,
  listId: string,
  chosen: ShoppingEvent,
  clock: Clock,
  again = false,
): DeviceEvent {
  if (view.status !== 'conflict') throw new Error('Only a line in conflict can be resolved.');
  const others = view.heads.filter((head) => head.id !== chosen.id).map((head) => head.id);
  if (others.length === view.heads.length) throw new Error('The chosen event is no head.');
  if (again && !view.heads.every((head) => head.status === 'bought')) {
    throw new Error('"Both bought" needs two heads with bought.');
  }
  return {
    id: clock.newId(),
    listId,
    key: view.line.key,
    basedOn: chosen.id,
    resolves: others,
    status: chosen.status,
    ...(again ? { again: true } : {}),
    at: clock.now(),
  };
}

/** The pending change for a new event; its id is the event id, so that sending can remove it. */
export function pendingOf(event: DeviceEvent): PendingChange {
  return { id: event.id, area: 'shopping', createdAt: event.at, body: event };
}

/**
 * The id of what may be taken back on the line: its last unsent event, else a line written down
 * without network (ADR-043); `undefined` when there is none.
 */
export function undoPending(pending: readonly PendingChange[], key: string): string | undefined {
  const ids = new Set(pending.map((change) => change.id));
  const own = pendingEventsOf(pending).filter((event) => event.key === key);
  // The last one is the one no other unsent event builds on.
  const last = own.filter((event) => !own.some((other) => other.basedOn === event.id)).at(-1);
  if (last !== undefined) return ids.has(last.id) ? last.id : undefined;
  return pendingAddsOf(pending).find((add) => add.key === key)?.id;
}

/** Adds events the server accepted to the copy, so that the list stays right until the next sync. */
export async function addShoppingEvents(
  device: DeviceState,
  store: LocalStore,
  events: readonly ShoppingEvent[],
): Promise<void> {
  const stored = await store.readArea('shopping');
  const current = await readShoppingSnapshot(store);
  if (stored === undefined || current === undefined || events.length === 0) return;
  const known = new Set(current.events.map((event) => event.id));
  const next = {
    ...current,
    events: [...current.events, ...events.filter((e) => !known.has(e.id))],
  };
  await store.writeArea({ ...stored, data: next });
  const info = device.areas.shopping;
  if (info !== undefined) info.count = next.list?.list.lines.length ?? 0;
}

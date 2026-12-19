// Stores as pure functions: order of the aisles, lines sorted for a store, which store has a food, which stores carry a line (L3, ADR-076), where a line is planned (ADR-014, ADR-016).
import { AISLES, type Aisle, type ShoppingEvent, type ShoppingLine, type Store } from './schema.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byName = (a: Store, b: Store): number =>
  a.name.localeCompare(b.name, 'de') || compareText(a.id, b.id);

/** The aisles of the store in its order, the ones it does not name after them in the order of `AISLES`; without a store `AISLES`. */
export function aisleOrderOf(store: Store | undefined): Aisle[] {
  const own = store?.aisleOrder ?? [];
  return [...own, ...AISLES.filter((aisle) => !own.includes(aisle))];
}

/** By the aisles of the store (or the default order), inside an aisle by name (de), then key. */
export function sortLines(lines: readonly ShoppingLine[], store?: Store): ShoppingLine[] {
  const order = aisleOrderOf(store);
  const aisle = (line: ShoppingLine): number => order.indexOf(line.aisle);
  return [...lines].sort(
    (a, b) =>
      aisle(a) - aisle(b) || a.name.localeCompare(b.name, 'de') || compareText(a.key, b.key),
  );
}

/** The stores where the food is bought („kaufe ich hier“), by name (de), then id. */
export function storesFor(foodId: string, stores: readonly Store[]): Store[] {
  return stores.filter((store) => store.foodIds.includes(foodId)).sort(byName);
}

/** The stores where the product is bought („kaufe ich hier“, L3), by name (de), then id. */
export function storesForProduct(productId: string, stores: readonly Store[]): Store[] {
  return stores.filter((store) => (store.productIds ?? []).includes(productId)).sort(byName);
}

/** The stores that carry the line (ADR-076): those of its product if there are any, else those of its food, else none. */
export function carryingStores(line: ShoppingLine, stores: readonly Store[]): Store[] {
  if (line.productId !== undefined) {
    const own = storesForProduct(line.productId, stores);
    if (own.length > 0) return own;
  }
  return line.foodId === undefined ? [] : storesFor(line.foodId, stores);
}

/** The first other store by name that carries the line (product before food); `undefined` when none does. */
export function otherStore(
  line: ShoppingLine,
  currentStoreId: string | undefined,
  stores: readonly Store[],
): Store | undefined {
  return carryingStores(line, stores).find((store) => store.id !== currentStoreId);
}

/**
 * The store a line is planned at: the newest `storeId` on the way back from the only head over
 * `basedOn`, also `null` („Kein Laden“, L2); `undefined` without one or in a conflict.
 */
export function plannedStoreId(
  events: readonly ShoppingEvent[],
  heads: readonly ShoppingEvent[],
): string | null | undefined {
  if (heads.length !== 1) return undefined;
  const byId = new Map(events.map((event) => [event.id, event]));
  const seen = new Set<string>();
  let event: ShoppingEvent | undefined = heads[0];
  while (event !== undefined && !seen.has(event.id)) {
    if (event.storeId !== undefined) return event.storeId;
    seen.add(event.id);
    event = event.basedOn === null ? undefined : byId.get(event.basedOn);
  }
  return undefined;
}

/** The store a line belongs to (ADR-063): own choice, else the chosen store if it carries the line (product before food), else the first other by name, else none. */
export function storeOfLine(
  line: ShoppingLine,
  planned: string | null | undefined,
  chosenStoreId: string | undefined,
  stores: readonly Store[],
): Store | undefined {
  if (planned === null) return undefined;
  if (planned !== undefined) return stores.find((s) => s.id === planned);
  const carrying = carryingStores(line, stores);
  return carrying.find((s) => s.id === chosenStoreId) ?? carrying[0];
}

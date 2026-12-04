// Stores as pure functions: order of the aisles, lines sorted for a store, which store has a food, where a line is planned (ADR-014, ADR-016).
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

/** The first other store by name that has the line's food; `undefined` for a line without food or when none has it. */
export function otherStore(
  line: ShoppingLine,
  currentStoreId: string | undefined,
  stores: readonly Store[],
): Store | undefined {
  if (line.foodId === undefined) return undefined;
  return storesFor(line.foodId, stores).find((store) => store.id !== currentStoreId);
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

/** The store a line belongs to (ADR-063): own choice, else the chosen store if it carries the food, else the first other by name, else none. */
export function storeOfLine(
  line: ShoppingLine,
  planned: string | null | undefined,
  chosenStoreId: string | undefined,
  stores: readonly Store[],
): Store | undefined {
  if (planned === null) return undefined;
  if (planned !== undefined) return stores.find((s) => s.id === planned);
  if (line.foodId === undefined) return undefined;
  const carrying = storesFor(line.foodId, stores);
  return carrying.find((s) => s.id === chosenStoreId) ?? carrying[0];
}

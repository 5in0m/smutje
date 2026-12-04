// Which lines of the shopping list a basket ticks off: same product, or the same food for a line without product; each line once (ADR-013, ADR-028).
import type { BasketLine } from './basket.ts';
import type { Product, ShoppingEvent, ShoppingList } from './schema.ts';
import { lineState } from './shopping.ts';

/**
 * A planned line of the list is hit by a basket line with the same product, or, when the list line
 * has no product, with the same food (from the basket line or its product). Each list line at most
 * once, in the order of the basket lines. `productIds` names the product of each basket line by its
 * event id, including products the booking just made.
 */
export function matchBasketToList(input: {
  lines: readonly BasketLine[];
  list: ShoppingList;
  events: readonly ShoppingEvent[];
  productIds: ReadonlyMap<string, string>;
  products: readonly Product[];
}): { key: string; eventId: string }[] {
  const open = input.list.lines.filter(
    (line) =>
      lineState(input.events.filter((event) => event.key === line.key)).status === 'planned',
  );
  const taken = new Set<string>();
  const hits: { key: string; eventId: string }[] = [];
  for (const line of input.lines) {
    const productId = input.productIds.get(line.eventId) ?? line.productId;
    const foodId =
      line.foodId ?? input.products.find((product) => product.id === productId)?.foodId;
    const hit = open.find(
      (listLine) =>
        !taken.has(listLine.key) &&
        (listLine.productId === undefined
          ? foodId !== undefined && listLine.foodId === foodId
          : listLine.productId === productId),
    );
    if (hit === undefined) continue;
    taken.add(hit.key);
    hits.push({ key: hit.key, eventId: line.eventId });
  }
  return hits;
}

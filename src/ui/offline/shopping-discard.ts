// Names a line the list may no longer have and discards the unsent status events of this device (X14, ADR-017).
import type { LocalStore } from '../local/store.ts';
import { pendingEventEntriesOf } from './shopping-local.ts';

/** The name behind a line key: `name|<name>|<unit>` → `<name>`, `<foodId>|<family>` → the food's name, else the food id. */
export function nameOfKey(key: string, foods: readonly { id: string; name: string }[]): string {
  const [head = key, rest = ''] = key.split('|');
  if (head === 'name') return rest;
  return foods.find((food) => food.id === head)?.name ?? head;
}

/** Removes every unsent status event of the shopping list from this device; baskets and lines written down stay. Answers how many. */
export async function discardShoppingEvents(store: LocalStore): Promise<number> {
  const entries = pendingEventEntriesOf(await store.listPending());
  await store.removePending(entries.map((entry) => entry.pendingId));
  return entries.length;
}

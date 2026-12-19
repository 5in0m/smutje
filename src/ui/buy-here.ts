// „Kaufe ich bei“ in the editors of product, food and household article: which stores carry it, whether the choice changed, saving it (L4, ADR-076).
import { buyHereResponse, type BuyHereTarget } from '../domain/contract/stores.ts';
import type { Store } from '../domain/model/schema.ts';
import { storesFor, storesForProduct } from '../domain/model/stores.ts';
import { sendJson } from './api/client.ts';

/** The ids of the stores that carry the target, by name (de). */
export function carriedBy(target: BuyHereTarget, stores: readonly Store[]): string[] {
  const found =
    target.kind === 'product' ? storesForProduct(target.id, stores) : storesFor(target.id, stores);
  return found.map((store) => store.id);
}

/** True when both hold the same store ids, order aside. */
export function sameStores(a: readonly string[], b: readonly string[]): boolean {
  const first = new Set(a);
  return first.size === new Set(b).size && b.every((id) => first.has(id));
}

/** Sends the choice when it differs from `before`; `unchanged`, `saved` or `failed`. */
export async function saveBuyHere(
  target: BuyHereTarget,
  before: readonly string[],
  after: readonly string[],
): Promise<'unchanged' | 'saved' | 'failed'> {
  if (sameStores(before, after)) return 'unchanged';
  const result = await sendJson(
    'PUT',
    '/api/stores/buy-here',
    { target, storeIds: [...after] },
    buyHereResponse,
  );
  return result.ok ? 'saved' : 'failed';
}

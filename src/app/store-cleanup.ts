// The stores that carry a food or product, changed as write operations for one command: setting „Kaufe ich bei“ and deleting (L3, ADR-076).
import { storeSchema, type Store } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';

export type BuyHereKind = 'food' | 'product';

const listOf = (store: Store, kind: BuyHereKind): string[] =>
  kind === 'food' ? store.foodIds : (store.productIds ?? []);

/** One `put` per valid store whose list must change so that exactly `storeIds` carry the id; invalid store documents stay untouched. */
export function buyHereOps(
  documents: DocumentStore,
  kind: BuyHereKind,
  id: string,
  storeIds: ReadonlySet<string>,
): WriteOp[] {
  const ops: WriteOp[] = [];
  for (const doc of documents.list('store')) {
    const parsed = storeSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    const store = parsed.data;
    const list = listOf(store, kind);
    const has = list.includes(id);
    const want = storeIds.has(store.id);
    if (has === want) continue;
    const next = want ? [...list, id] : list.filter((other) => other !== id);
    const data: Store =
      kind === 'food' ? { ...store, foodIds: next } : { ...store, productIds: next };
    ops.push({ type: 'put', kind: 'store', id: store.id, expectedVersion: doc.version, data });
  }
  return ops;
}

/** Takes the id out of every store (deleting a food or product). */
export function withoutInStores(
  documents: DocumentStore,
  kind: BuyHereKind,
  id: string,
): WriteOp[] {
  return buyHereOps(documents, kind, id, new Set());
}

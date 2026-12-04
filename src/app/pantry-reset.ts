// „Vorrat auf null“: one command that empties the whole pantry with its photos and, for `all`, deletes purchases and waste notes too (G3, ADR-011).
import type { PantryResetMode } from '../domain/contract/pantry.ts';
import { pantryItemSchema } from '../domain/model/schema.ts';
import type { DocumentKind, DocumentStore, WriteOp } from '../domain/ports.ts';
import type { CommandContext } from './context.ts';
import { photoDeleteOps } from './photos.ts';

export interface PantryResetResult {
  items: number;
  purchases: number;
  waste: number;
  tx: number | null;
}

/**
 * Command `pantry.reset`: deletes every `pantry-item` with its photo; with `all` also every
 * `purchase` and `pantry-waste`. Nothing else is touched. With nothing to delete nothing is
 * written and `tx` is `null`. Undo brings everything back.
 */
export function resetPantry(
  store: DocumentStore,
  ctx: CommandContext,
  mode: PantryResetMode,
): PantryResetResult {
  const ops: WriteOp[] = [];
  const deletes = (kind: DocumentKind): number => {
    const docs = store.list(kind);
    for (const doc of docs)
      ops.push({ type: 'delete', kind, id: doc.id, expectedVersion: doc.version });
    return docs.length;
  };
  const items = store.list('pantry-item');
  for (const doc of items) {
    ops.push({ type: 'delete', kind: 'pantry-item', id: doc.id, expectedVersion: doc.version });
    const parsed = pantryItemSchema.safeParse(doc.data);
    if (parsed.success) ops.push(...photoDeleteOps(store, parsed.data.photoId));
  }
  const purchases = mode === 'all' ? deletes('purchase') : 0;
  const waste = mode === 'all' ? deletes('pantry-waste') : 0;
  if (ops.length === 0) return { items: 0, purchases: 0, waste: 0, tx: null };
  const result = store.write({ command: 'pantry.reset', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return { items: 0, purchases: 0, waste: 0, tx: null };
  return { items: items.length, purchases, waste, tx: result.tx };
}

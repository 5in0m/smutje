// Restating pantry items counted in packs into the fill of their product once at start (P55, V17, ADR-048, ADR-071).
import { itemInFill } from '../domain/model/package.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import type { CommandContext } from './context.ts';
import { listPantry } from './pantry.ts';
import { listProducts } from './products.ts';

/** Command `pantry.restateToFill`: every pantry item `itemInFill` changes, in one command; writes nothing if none; only the count comes back. */
export function restateCountedStock(store: DocumentStore, ctx: CommandContext): { items: number } {
  const products = new Map(
    listProducts(store).products.map(({ product }) => [product.id, product]),
  );
  const ops: WriteOp[] = [];
  for (const { item, version } of listPantry(store).items) {
    const product = item.productId === undefined ? undefined : products.get(item.productId);
    const data = itemInFill(item, product);
    if (data === item) continue;
    ops.push({ type: 'put', kind: 'pantry-item', id: item.id, expectedVersion: version, data });
  }
  if (ops.length === 0) return { items: 0 };
  const result = store.write({ command: 'pantry.restateToFill', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) throw new Error('pantry.restateToFill: a document changed while restating');
  return { items: ops.length };
}

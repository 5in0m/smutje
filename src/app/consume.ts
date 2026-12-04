// „Verbraucht“ and „Weggeworfen“: one command that shrinks or deletes a pantry item (with its photo) and, for waste, notes what went (V9, ADR-011, ADR-038).
import type { consumeRequest } from '../domain/contract/consume.ts';
import { measuresOf } from '../domain/foods/measures.ts';
import { consumeAmount } from '../domain/model/consume.ts';
import { pantryItemSchema, type PantryWaste } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import type { z } from 'zod';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getFood } from './foods.ts';
import { getProduct } from './products.ts';
import { photoDeleteOps } from './photos.ts';

type ConsumeInput = z.infer<typeof consumeRequest>;

/**
 * Command `pantry.consume`: the item keeps what is left (an opened pack stays with its rest) or,
 * with nothing left, is deleted together with its photo. With `waste` a `pantry-waste` document
 * notes what went, dated today. A choice the item cannot take (too much, another unit family, no
 * quantity) is `invalid`. Undo brings back the item, the photo and removes the note.
 */
export function consumePantryItem(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: ConsumeInput,
): CommandResult<{ deleted: boolean; version?: number; tx: number }> {
  const doc = store.get('pantry-item', id);
  const parsed = pantryItemSchema.safeParse(doc?.data);
  if (doc === undefined || !parsed.success) return { ok: false, reason: 'not-found' };
  const item = parsed.data;
  const product =
    item.productId === undefined ? undefined : getProduct(store, item.productId)?.product;
  const food = item.foodId === undefined ? undefined : getFood(store, item.foodId)?.food;
  const outcome = consumeAmount(item, input.choice, product, measuresOf(food));
  if (!outcome.ok) return { ok: false, reason: 'invalid', findings: outcome.findings };
  const { left, gone } = outcome;
  const ops: WriteOp[] = [];
  if (left === undefined) {
    ops.push(
      { type: 'delete', kind: 'pantry-item', id, expectedVersion: input.version },
      ...photoDeleteOps(store, item.photoId),
    );
  } else {
    const data =
      left.portions !== undefined && item.leftover !== undefined
        ? { ...item, leftover: { ...item.leftover, portions: left.portions } }
        : { ...item, amount: left.amount };
    ops.push({ type: 'put', kind: 'pantry-item', id, expectedVersion: input.version, data });
  }
  if (input.waste) {
    const wasteId = ctx.newId();
    const note: PantryWaste = {
      id: wasteId,
      date: ctx.now.slice(0, 10),
      name: item.name,
      ...(item.foodId === undefined ? {} : { foodId: item.foodId }),
      ...(item.productId === undefined ? {} : { productId: item.productId }),
      ...gone,
    };
    ops.push({ type: 'put', kind: 'pantry-waste', id: wasteId, expectedVersion: null, data: note });
  }
  const result = store.write({ command: 'pantry.consume', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return {
    ok: true,
    value:
      left === undefined
        ? { deleted: true, tx: result.tx }
        : { deleted: false, version: result.documents[0]?.version ?? 1, tx: result.tx },
  };
}

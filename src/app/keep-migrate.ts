// Moving „Immer da“ to the minimum stock once at start: the food of a staple item gets `keep`, every item loses `staple`, in one command (P34, V10, ADR-053).
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';

/**
 * Command `pantry.migrateStaples`: for each item with `staple: true` and a food, the food gets
 * `keep: {}` unless it has a `keep`; then every item with `staple` (true or false) is written without
 * it. An item without food loses „Immer da“ without replacement. Writes nothing if there is nothing;
 * only counts come back.
 */
export function migrateStaples(
  store: DocumentStore,
  ctx: CommandContext,
): { foods: number; items: number } {
  const withStaple = listPantry(store).items.filter(({ item }) => item.staple !== undefined);
  if (withStaple.length === 0) return { foods: 0, items: 0 };
  const kept = new Set(
    withStaple.flatMap(({ item }) =>
      item.staple === true && item.foodId !== undefined ? [item.foodId] : [],
    ),
  );
  const ops: WriteOp[] = [];
  for (const { food, version } of listFoods(store).foods) {
    if (!kept.has(food.id) || food.keep !== undefined) continue;
    ops.push({
      type: 'put',
      kind: 'food',
      id: food.id,
      expectedVersion: version,
      data: { ...food, keep: {} },
    });
  }
  const foods = ops.length;
  for (const { item, version } of withStaple) {
    const data = { ...item };
    delete data.staple;
    ops.push({ type: 'put', kind: 'pantry-item', id: item.id, expectedVersion: version, data });
  }
  const result = store.write({ command: 'pantry.migrateStaples', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) throw new Error('pantry.migrateStaples: a document changed while moving');
  return { foods, items: withStaple.length };
}

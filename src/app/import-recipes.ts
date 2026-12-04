// Loads a recipe exchange (the collection from step 10) as one command; recipes already there are skipped, foods are matched (ADR-010, ADR-031).
import type { RecipeExchange } from '../domain/model/schema.ts';
import { recipeSchema } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { foodAssigner } from './recipes.ts';

export const MAX_IMPORT_RECIPES = 5000;

/**
 * A recipe whose `source.key` a recipe in the store (or an earlier one of the file) already
 * carries is skipped. All others get a new id and the status of the file, else `review`; their
 * ingredients get foods like a saved recipe (`foodAssigner`), an unknown sent `foodId` drops out.
 * Nothing new: nothing is written and `tx` is null.
 */
export function importRecipes(
  store: DocumentStore,
  ctx: CommandContext,
  exchange: RecipeExchange,
): CommandResult<{ created: number; skipped: number; tx: number | null }> {
  if (exchange.recipes.length > MAX_IMPORT_RECIPES) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'recipes', code: 'too-many' }],
    };
  }
  const known = new Set<string>();
  for (const doc of store.list('recipe')) {
    const key = recipeSchema.safeParse(doc.data).data?.source.key;
    if (key !== undefined) known.add(key);
  }
  const assign = foodAssigner(store);
  const ops: WriteOp[] = [];
  let skipped = 0;
  for (const [index, entry] of exchange.recipes.entries()) {
    const key = entry.source.key;
    if (key !== undefined && known.has(key)) {
      skipped += 1;
      continue;
    }
    const id = ctx.newId();
    const parsed = recipeSchema.safeParse({
      ...entry,
      ingredients: assign(entry.ingredients, undefined),
      id,
      status: entry.status ?? 'review',
    });
    if (!parsed.success) {
      return {
        ok: false,
        reason: 'invalid',
        findings: [{ level: 'error', path: `recipes.${String(index)}`, code: 'invalid-recipe' }],
      };
    }
    if (key !== undefined) known.add(key);
    ops.push({ type: 'put', kind: 'recipe', id, expectedVersion: null, data: parsed.data });
  }
  if (ops.length === 0) return { ok: true, value: { created: 0, skipped, tx: null } };
  const result = store.write({ command: 'import.recipes', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { created: ops.length, skipped, tx: result.tx } };
}

// "Zuordnung nachholen" and "Alles neu zuordnen": counts what would change, and one command that assigns foods in all recipes and pantry items and moves items to a fitting location (ADR-031, ADR-047, P21).
import { planBackfill, type BackfillPlan } from '../domain/foods/backfill.ts';
import { planReassign } from '../domain/foods/reassign.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { readAllRecipes } from './recipes.ts';
import { getSettings } from './settings.ts';

export interface BackfillCounts {
  recipes: number;
  ingredients: number;
  pantryItems: number;
  moved: number;
}

export type BackfillMode = 'missing' | 'all';

function plan(store: DocumentStore, mode: BackfillMode): BackfillPlan {
  const settings = getSettings(store);
  return (mode === 'all' ? planReassign : planBackfill)({
    recipes: readAllRecipes(store).recipes,
    pantry: listPantry(store).items,
    foods: listFoods(store).foods.map((entry) => entry.food),
    ignored: new Set(settings.ignoredTerms ?? []),
    locations: settings.locations,
  });
}

function countsOf(backfill: BackfillPlan): BackfillCounts {
  return {
    recipes: backfill.recipes.length,
    ingredients: backfill.recipes.reduce((sum, entry) => sum + entry.assigned, 0),
    pantryItems: backfill.pantry.length,
    moved: backfill.pantry.filter((entry) => entry.moved).length,
  };
}

/** Reads only. */
export function previewBackfill(
  store: DocumentStore,
  mode: BackfillMode = 'missing',
): BackfillCounts {
  return countsOf(plan(store, mode));
}

/**
 * Command `foods.backfill` (`'missing'`) or `foods.reassign` (`'all'`): every changed recipe and
 * pantry item in one write, each against its version; nothing to do writes nothing (`tx: null`).
 * Open shopping lists stay as they are.
 */
export function backfillFoods(
  store: DocumentStore,
  ctx: CommandContext,
  mode: BackfillMode = 'missing',
): CommandResult<BackfillCounts & { tx: number | null }> {
  const backfill = plan(store, mode);
  const counts = countsOf(backfill);
  const ops: WriteOp[] = [
    ...backfill.recipes.map(({ recipe, version }): WriteOp => ({
      type: 'put',
      kind: 'recipe',
      id: recipe.id,
      expectedVersion: version,
      data: recipe,
    })),
    ...backfill.pantry.map(({ item, version }): WriteOp => ({
      type: 'put',
      kind: 'pantry-item',
      id: item.id,
      expectedVersion: version,
      data: item,
    })),
  ];
  if (ops.length === 0) return { ok: true, value: { ...counts, tx: null } };
  const result = store.write(
    { command: mode === 'all' ? 'foods.reassign' : 'foods.backfill', by: ctx.by, at: ctx.now },
    ops,
  );
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { ...counts, tx: result.tx } };
}

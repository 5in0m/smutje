// „Vorgekocht“: the dish of a plan entry or a recipe goes into the pantry as a leftover (the ingredients leave as for „Gekocht“); „Gegessen“ then takes only its portions (see `markCooked`), and taking it back books the ingredients back (ARCHITECTURE.md §7, ADR-064).
import type { Finding } from '../domain/model/result.ts';
import { preparedItem } from '../domain/model/prepared.ts';
import { planEntrySchema, type PlanEntry } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { bookBackOps, cookOps } from './cooking.ts';
import { getRecipe } from './recipes.ts';
import { getSettings } from './settings.ts';

type Takes = readonly { pantryItemId: string; take: number }[];

function getEntry(
  store: DocumentStore,
  id: string,
): { entry: PlanEntry; version: number } | undefined {
  const doc = store.get('plan-entry', id);
  if (doc === undefined) return undefined;
  const parsed = planEntrySchema.safeParse(doc.data);
  return parsed.success ? { entry: parsed.data, version: doc.version } : undefined;
}

const invalid = (path: string, code: string): CommandResult<never> => {
  const findings: Finding[] = [{ level: 'error', path, code }];
  return { ok: false, reason: 'invalid', findings };
};

/**
 * Command `plan.prepared`: the entry gets `prepared` (what went and the dish made), stays
 * `cooked: false`; the takes and the dish are written in the same write. An entry that is cooked
 * or prepared is a `conflict`; one without a recipe or with a leftover is `invalid`.
 */
export function markPrepared(
  store: DocumentStore,
  ctx: CommandContext,
  entryId: string,
  input: { version: number; takes: Takes; portions: number; locationId: string },
): CommandResult<{ version: number; tx: number }> {
  const stored = getEntry(store, entryId);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const { entry } = stored;
  if (entry.cooked || entry.prepared !== undefined) {
    return { ok: false, reason: 'conflict', actualVersion: stored.version };
  }
  const recipe = entry.recipeId === undefined ? undefined : getRecipe(store, entry.recipeId);
  if (recipe === undefined || entry.leftoverId !== undefined)
    return invalid('recipeId', 'no-recipe');
  const settings = getSettings(store);
  if (!settings.locations.some((place) => place.id === input.locationId)) {
    return invalid('locationId', 'unknown-location');
  }
  const cooking = cookOps(store, ctx, recipe.recipe, input.takes, undefined);
  if (!cooking.ok) return cooking.result;
  const itemId = ctx.newId();
  const item = preparedItem(
    recipe.recipe,
    input.portions,
    ctx.now.slice(0, 10),
    input.locationId,
    settings,
  );
  const ops: WriteOp[] = [
    {
      type: 'put',
      kind: 'plan-entry',
      id: entryId,
      expectedVersion: input.version,
      data: {
        ...entry,
        prepared: { takes: cooking.cookLog.takes, leftoverItemId: itemId },
      },
    },
    ...cooking.ops,
    {
      type: 'put',
      kind: 'pantry-item',
      id: itemId,
      expectedVersion: null,
      data: { ...item, id: itemId },
    },
  ];
  const result = store.write({ command: 'plan.prepared', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/**
 * Command `plan.unprepared`: books the ingredients back and deletes the dish; only while the
 * entry is prepared and not eaten, else a `conflict`.
 */
export function markUnprepared(
  store: DocumentStore,
  ctx: CommandContext,
  entryId: string,
  input: { version: number },
): CommandResult<{ version: number; tx: number }> {
  const stored = getEntry(store, entryId);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const { prepared, ...entry } = stored.entry;
  if (prepared === undefined || entry.cooked) {
    return { ok: false, reason: 'conflict', actualVersion: stored.version };
  }
  const ops: WriteOp[] = [
    { type: 'put', kind: 'plan-entry', id: entryId, expectedVersion: input.version, data: entry },
    ...bookBackOps(store, ctx, prepared),
  ];
  const result = store.write({ command: 'plan.unprepared', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/**
 * Command `recipe.prepared`: „Vorgekocht“ for a recipe that is not on the plan: the takes and the
 * dish in the pantry, no plan entry. Undo goes through the `tx`.
 */
export function prepareNow(
  store: DocumentStore,
  ctx: CommandContext,
  recipeId: string,
  input: { takes: Takes; portions: number; locationId: string },
): CommandResult<{ itemId: string; tx: number }> {
  const recipe = getRecipe(store, recipeId);
  if (recipe === undefined) return { ok: false, reason: 'not-found' };
  const settings = getSettings(store);
  if (!settings.locations.some((place) => place.id === input.locationId)) {
    return invalid('locationId', 'unknown-location');
  }
  const cooking = cookOps(store, ctx, recipe.recipe, input.takes, undefined);
  if (!cooking.ok) return cooking.result;
  const itemId = ctx.newId();
  const item = preparedItem(
    recipe.recipe,
    input.portions,
    ctx.now.slice(0, 10),
    input.locationId,
    settings,
  );
  const result = store.write({ command: 'recipe.prepared', by: ctx.by, at: ctx.now }, [
    ...cooking.ops,
    {
      type: 'put',
      kind: 'pantry-item',
      id: itemId,
      expectedVersion: null,
      data: { ...item, id: itemId },
    },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { itemId, tx: result.tx } };
}

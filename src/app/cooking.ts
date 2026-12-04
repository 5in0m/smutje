// „Gekocht“: the proposal what leaves the pantry, the command that marks the entry cooked and takes the confirmed amounts in one write, „Gekocht“ for a recipe not on the plan, and „Gekocht zurücknehmen“ that books them back; „Gegessen“ for a leftover on the plan (ARCHITECTURE.md §7, ADR-011, ADR-019, ADR-045).
import type { CookingPreview, RecipeCookingPreview } from '../domain/contract/cooking.ts';
import { planConsumption, type ConsumeLine } from '../domain/model/cooking.ts';
import { leftoverItem } from '../domain/model/consume.ts';
import type { Finding } from '../domain/model/result.ts';
import {
  pantryItemSchema,
  planEntrySchema,
  type CookLog,
  type FoodMeasures,
  type PantryItem,
  type PlanEntry,
  type Recipe,
} from '../domain/model/schema.ts';
import { measuresOf } from '../domain/foods/measures.ts';
import { convertFor } from '../domain/model/measure.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getFood, listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { listProducts } from './products.ts';
import { getRecipe } from './recipes.ts';
import { eatLeftoverOps, returnLeftoverOp } from './leftover-meal.ts';
import { getSettings } from './settings.ts';

const round2 = (value: number): number => Math.round(value * 100) / 100;

function getEntry(
  store: DocumentStore,
  id: string,
): { entry: PlanEntry; version: number } | undefined {
  const doc = store.get('plan-entry', id);
  if (doc === undefined) return undefined;
  const parsed = planEntrySchema.safeParse(doc.data);
  return parsed.success ? { entry: parsed.data, version: doc.version } : undefined;
}

/** Reads only; an entry without a recipe (or with one that is gone) proposes nothing. With `only` just the ticked ingredients (ADR-045). */
export function previewCooking(
  store: DocumentStore,
  entryId: string,
  only?: ReadonlySet<number>,
): CookingPreview | undefined {
  const stored = getEntry(store, entryId);
  if (stored === undefined) return undefined;
  const { entry, version } = stored;
  const recipe = entry.recipeId === undefined ? undefined : getRecipe(store, entry.recipeId);
  const prepared = entry.prepared !== undefined;
  // A prepared dish only takes portions, so nothing is proposed (J4).
  const { lines, unmatched } =
    recipe === undefined || prepared
      ? { lines: [], unmatched: [] }
      : consumption(store, entry, recipe.recipe, only);
  return {
    version,
    cooked: entry.cooked,
    persons: entry.persons,
    date: entry.date,
    prepared,
    lines,
    unmatched,
  };
}

/** Reads only: the proposal for a recipe that is not on the plan; `undefined` without the recipe (ADR-045). */
export function previewRecipeCooking(
  store: DocumentStore,
  recipeId: string,
  input: { persons: number; multiple?: number | undefined; only?: ReadonlySet<number> | undefined },
): RecipeCookingPreview | undefined {
  const recipe = getRecipe(store, recipeId);
  if (recipe === undefined) return undefined;
  const entry = {
    persons: input.persons,
    ...(input.multiple === undefined ? {} : { multiple: input.multiple }),
  };
  return consumption(store, entry, recipe.recipe, input.only);
}

function consumption(
  store: DocumentStore,
  entry: Pick<PlanEntry, 'persons' | 'multiple'>,
  recipe: Recipe,
  only: ReadonlySet<number> | undefined,
): { lines: ConsumeLine[]; unmatched: string[] } {
  return planConsumption({
    entry,
    recipe,
    pantry: listPantry(store).items.map((item) => item.item),
    foods: listFoods(store).foods.map((food) => food.food),
    products: listProducts(store).products.map(({ product }) => product),
    settings: getSettings(store),
    ...(only === undefined ? {} : { only }),
  });
}

type Takes = readonly { pantryItemId: string; take: number }[];

/**
 * The writes „Gekocht“ makes besides the plan entry: each confirmed amount (in the unit of the
 * pantry item) taken from its item, an item at zero or below deleted, and with `leftoverPortions`
 * the leftover item (V9). `cookLog` holds each item as it was before, for „Gekocht zurücknehmen“.
 */
export function cookOps(
  store: DocumentStore,
  ctx: CommandContext,
  recipe: Recipe | undefined,
  takes: Takes,
  leftoverPortions: number | undefined,
): { ok: true; cookLog: CookLog; ops: WriteOp[] } | { ok: false; result: CommandResult<never> } {
  if (leftoverPortions !== undefined && recipe === undefined) {
    return {
      ok: false,
      result: {
        ok: false,
        reason: 'invalid',
        findings: [{ level: 'error', path: 'leftoverPortions', code: 'no-recipe' }],
      },
    };
  }
  const totals = new Map<string, number>();
  for (const { pantryItemId, take } of takes) {
    totals.set(pantryItemId, (totals.get(pantryItemId) ?? 0) + take);
  }
  const logged: CookLog['takes'] = [];
  const ops: WriteOp[] = [];
  for (const [id, take] of totals) {
    const doc = store.get('pantry-item', id);
    const item = pantryItemSchema.safeParse(doc?.data);
    if (doc === undefined || !item.success || item.data.amount === undefined) {
      return {
        ok: false,
        result: {
          ok: false,
          reason: 'invalid',
          findings: [{ level: 'error', path: 'takes', code: 'unknown-pantry-item' }],
        },
      };
    }
    logged.push({ take: round2(take), item: item.data });
    const left = round2(item.data.amount - take);
    ops.push(
      left <= 0
        ? { type: 'delete', kind: 'pantry-item', id, expectedVersion: doc.version }
        : {
            type: 'put',
            kind: 'pantry-item',
            id,
            expectedVersion: doc.version,
            data: { ...item.data, amount: left },
          },
    );
  }
  if (leftoverPortions === undefined || recipe === undefined) {
    return { ok: true, cookLog: { takes: logged }, ops };
  }
  const id = ctx.newId();
  const item = leftoverItem(recipe, leftoverPortions, ctx.now.slice(0, 10), getSettings(store));
  ops.push({
    type: 'put',
    kind: 'pantry-item',
    id,
    expectedVersion: null,
    data: { ...item, id },
  });
  return { ok: true, cookLog: { takes: logged, leftoverItemId: id }, ops };
}

/**
 * Command `plan.cooked`: sets `cooked` and makes the writes of `cookOps` in one write; for a
 * leftover on the plan („Gegessen“) those of `eatLeftoverOps` instead. An entry
 * already cooked is a `conflict`. Undo brings back the entry and every item.
 */
export function markCooked(
  store: DocumentStore,
  ctx: CommandContext,
  entryId: string,
  input: {
    version: number;
    takes: Takes;
    leftoverPortions?: number | undefined;
  },
): CommandResult<{ version: number; tx: number }> {
  const stored = getEntry(store, entryId);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  if (stored.entry.cooked) return { ok: false, reason: 'conflict', actualVersion: stored.version };
  const recipe =
    stored.entry.recipeId === undefined ? undefined : getRecipe(store, stored.entry.recipeId);
  // A leftover on the plan („Gegessen“, M4) only takes its portions from the leftover item.
  // A prepared dish (J4) likewise takes its portions from the dish; the ingredients went already.
  const eaten =
    stored.entry.prepared === undefined
      ? stored.entry
      : { leftoverId: stored.entry.prepared.leftoverItemId, persons: stored.entry.persons };
  const cooking =
    eaten.leftoverId === undefined
      ? cookOps(store, ctx, recipe?.recipe, input.takes, input.leftoverPortions)
      : (({ takes, ops }) => ({ ok: true as const, cookLog: { takes }, ops }))(
          eatLeftoverOps(store, eaten),
        );
  if (!cooking.ok) return cooking.result;
  const ops: WriteOp[] = [
    {
      type: 'put',
      kind: 'plan-entry',
      id: entryId,
      expectedVersion: input.version,
      data: { ...stored.entry, cooked: true, cookLog: cooking.cookLog },
    },
    ...cooking.ops,
  ];
  const result = store.write({ command: 'plan.cooked', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/**
 * Command `plan.cook-now`: „Gekocht“ for a recipe that is not on the plan. Creates a cooked entry
 * for `date` and `mealId` and makes the writes of `cookOps`, all in one write, so it counts for
 * „zuletzt gekocht“ and can be taken back like any cooked entry (ADR-045).
 */
export function cookNow(
  store: DocumentStore,
  ctx: CommandContext,
  recipeId: string,
  input: {
    date: string;
    mealId: string;
    persons: number;
    multiple?: number | undefined;
    takes: Takes;
    leftoverPortions?: number | undefined;
  },
): CommandResult<{ id: string; version: number; tx: number }> {
  const recipe = getRecipe(store, recipeId);
  if (recipe === undefined) return { ok: false, reason: 'not-found' };
  const findings: Finding[] = [];
  if (!getSettings(store).meals.some((meal) => meal.id === input.mealId)) {
    findings.push({ level: 'error', path: 'mealId', code: 'unknown-meal' });
  }
  if (input.multiple !== undefined && recipe.recipe.basis.kind !== 'fixed') {
    findings.push({ level: 'error', path: 'multiple', code: 'multiple-needs-fixed' });
  }
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const cooking = cookOps(store, ctx, recipe.recipe, input.takes, input.leftoverPortions);
  if (!cooking.ok) return cooking.result;
  const id = ctx.newId();
  const entry: PlanEntry = {
    id,
    date: input.date,
    mealId: input.mealId,
    recipeId,
    persons: input.persons,
    ...(input.multiple === undefined ? {} : { multiple: input.multiple }),
    cooked: true,
    origin: 'manual',
    cookLog: cooking.cookLog,
  };
  const result = store.write({ command: 'plan.cook-now', by: ctx.by, at: ctx.now }, [
    { type: 'put', kind: 'plan-entry', id, expectedVersion: null, data: entry },
    ...cooking.ops,
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 1, tx: result.tx } };
}

/** The amount of `take` (in the unit of `item`) added to `now`, if the units convert (same family or over the food's measures, ADR-057). */
function addBack(
  now: PantryItem,
  take: number,
  unit: PantryItem['unit'],
  measures: FoodMeasures,
): number | undefined {
  if (now.amount === undefined) return undefined;
  const converted = convertFor(take, unit, now.unit, measures);
  return converted === undefined ? undefined : round2(now.amount + converted);
}

/**
 * The writes that book a log back: every take returns (see `markUncooked`) and the dish the log
 * made (`leftoverItemId`) is deleted, if it is still there.
 */
export function bookBackOps(
  store: DocumentStore,
  ctx: CommandContext,
  log: CookLog | undefined,
): WriteOp[] {
  const ops: WriteOp[] = [];
  const totals = new Map<string, CookLog['takes'][number]>();
  for (const line of log?.takes ?? []) {
    const known = totals.get(line.item.id);
    totals.set(
      line.item.id,
      known === undefined ? line : { ...known, take: known.take + line.take },
    );
  }
  for (const [id, { take, item }] of totals) {
    if (item.leftover !== undefined) {
      const back = returnLeftoverOp(store, { take, item });
      if (back !== undefined) ops.push(back);
      continue;
    }
    const amount = round2(take);
    const doc = store.get('pantry-item', id);
    if (doc === undefined) {
      ops.push({
        type: 'put',
        kind: 'pantry-item',
        id,
        expectedVersion: null,
        data: { ...item, amount },
      });
      continue;
    }
    const now = pantryItemSchema.safeParse(doc.data);
    const food = item.foodId === undefined ? undefined : getFood(store, item.foodId)?.food;
    const sum = now.success ? addBack(now.data, amount, item.unit, measuresOf(food)) : undefined;
    if (now.success && sum !== undefined) {
      ops.push({
        type: 'put',
        kind: 'pantry-item',
        id,
        expectedVersion: doc.version,
        data: { ...now.data, amount: sum },
      });
    } else {
      const newId = ctx.newId();
      ops.push({
        type: 'put',
        kind: 'pantry-item',
        id: newId,
        expectedVersion: null,
        data: { ...item, id: newId, amount },
      });
    }
  }
  const leftover = log?.leftoverItemId;
  const leftoverDoc = leftover === undefined ? undefined : store.get('pantry-item', leftover);
  if (leftover !== undefined && leftoverDoc !== undefined) {
    ops.push({
      type: 'delete',
      kind: 'pantry-item',
      id: leftover,
      expectedVersion: leftoverDoc.version,
    });
  }
  return ops;
}

/**
 * Command `plan.uncooked`: sets `cooked: false`, drops `cookLog` and books every take back in one
 * write. An item still there with an amount of the same family gets the take added; one without
 * an amount or of another family stays, and the take comes back as a new item; a deleted item
 * comes back with its id. A leftover item of the entry is deleted. An entry cooked before E4 (no
 * `cookLog`) only gets `cooked: false`; one that is not cooked is a `conflict`.
 */
export function markUncooked(
  store: DocumentStore,
  ctx: CommandContext,
  entryId: string,
  input: { version: number },
): CommandResult<{ version: number; tx: number }> {
  const stored = getEntry(store, entryId);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  if (!stored.entry.cooked) return { ok: false, reason: 'conflict', actualVersion: stored.version };
  const { cookLog, ...entry } = stored.entry;
  const ops: WriteOp[] = [
    {
      type: 'put',
      kind: 'plan-entry',
      id: entryId,
      expectedVersion: input.version,
      data: { ...entry, cooked: false },
    },
  ];
  ops.push(...bookBackOps(store, ctx, cookLog));
  const result = store.write({ command: 'plan.uncooked', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

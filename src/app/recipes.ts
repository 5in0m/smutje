// Use cases of recipes: list, read, create, update, delete, approve; every change is one command; foods are matched on save (ARCHITECTURE.md §5, ADR-003, ADR-010, ADR-031).
import { z } from 'zod';
import { assignFoods } from '../domain/foods/assign.ts';
import { recipeFoods } from '../domain/foods/household.ts';
import { buildFoodIndex } from '../domain/foods/match.ts';
import { toRecipeSummary, type RecipeSummary } from '../domain/model/recipe-summary.ts';
import { validate } from '../domain/model/result.ts';
import {
  recipeDraftSchema,
  recipeSchema,
  recipeStatusSchema,
  type Ingredient,
  type Recipe,
  type RecipeStatus,
} from '../domain/model/schema.ts';
import { stepNoteFindings, withoutNotes } from '../domain/model/step-notes.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { learnFoodVariants, listFoods } from './foods.ts';
import { ratingDeleteOps } from './ratings.ts';
import { getSettings } from './settings.ts';

export interface FoodCorrection {
  text: string;
  foodId: string;
}

export type { RecipeSummary };

/** Valid recipes with their versions; documents that fail the schema are left out. */
export function readAllRecipes(store: DocumentStore): {
  recipes: { recipe: Recipe; version: number }[];
  invalid: number;
} {
  const recipes: { recipe: Recipe; version: number }[] = [];
  let invalid = 0;
  for (const doc of store.list('recipe')) {
    const parsed = recipeSchema.safeParse(doc.data);
    if (parsed.success) recipes.push({ recipe: parsed.data, version: doc.version });
    else invalid += 1;
  }
  return { recipes, invalid };
}

export function listRecipes(store: DocumentStore): { recipes: RecipeSummary[]; invalid: number } {
  const { recipes, invalid } = readAllRecipes(store);
  const summaries = recipes
    .map(({ recipe, version }) => toRecipeSummary(recipe, version))
    .sort(
      (a, b) => a.title.localeCompare(b.title, 'de') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  return { recipes: summaries, invalid };
}

export function getRecipe(
  store: DocumentStore,
  id: string,
): { recipe: Recipe; version: number } | undefined {
  const doc = store.get('recipe', id);
  if (doc === undefined) return undefined;
  const parsed = recipeSchema.safeParse(doc.data);
  return parsed.success ? { recipe: parsed.data, version: doc.version } : undefined;
}

function put(id: string, expectedVersion: number | null, recipe: Recipe): WriteOp {
  return { type: 'put', kind: 'recipe', id, expectedVersion, data: recipe };
}

/** Foods of the database and the household's ignored texts, built once; the stored version keeps its choices (F4). */
export function foodAssigner(
  store: DocumentStore,
): (ingredients: readonly Ingredient[], before: readonly Ingredient[] | undefined) => Ingredient[] {
  // Household articles never go into recipes (P29).
  const foods = recipeFoods(listFoods(store).foods.map((entry) => entry.food));
  const known = new Set(foods.map((food) => food.id));
  const ignored = new Set(getSettings(store).ignoredTerms ?? []);
  const index = buildFoodIndex(foods);
  return (ingredients, before) => assignFoods(ingredients, before, index, known, ignored);
}

/**
 * Status `approved` unless given: a recipe typed in the editor needs no review (ADR-010).
 * Foods are matched by `assignFoods`; `corrections` are remembered in the same command (ADR-031).
 */
export function createRecipe(
  store: DocumentStore,
  ctx: CommandContext,
  input: unknown,
  status: RecipeStatus = 'approved',
  corrections: readonly FoodCorrection[] = [],
): CommandResult<{ id: string; version: number; tx: number }> {
  const draft = validate(recipeDraftSchema, input);
  if (!draft.ok) return { ok: false, reason: 'invalid', findings: draft.findings };
  const range = stepNoteFindings(draft.value);
  if (range.length > 0) return { ok: false, reason: 'invalid', findings: range };
  const id = ctx.newId();
  const ingredients = foodAssigner(store)(draft.value.ingredients, undefined);
  const result = store.write({ command: 'recipe.create', by: ctx.by, at: ctx.now }, [
    put(id, null, { ...draft.value, ingredients, id, status }),
    ...learnFoodVariants(store, corrections),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { id, version: result.documents[0]?.version ?? 1, tx: result.tx } };
}

/** Keeps the status of the stored recipe and, through `assignFoods`, its foods. */
export function updateRecipe(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  input: unknown,
  corrections: readonly FoodCorrection[] = [],
): CommandResult<{ version: number; tx: number }> {
  const draft = validate(recipeDraftSchema, input);
  if (!draft.ok) return { ok: false, reason: 'invalid', findings: draft.findings };
  const range = stepNoteFindings(draft.value);
  if (range.length > 0) return { ok: false, reason: 'invalid', findings: range };
  const stored = store.get('recipe', id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const data = stored.data;
  const oldStatus = recipeStatusSchema.safeParse(
    typeof data === 'object' && data !== null && 'status' in data ? data.status : undefined,
  );
  // A broken stored recipe goes back to review.
  const status = oldStatus.success ? oldStatus.data : 'review';
  const before = getRecipe(store, id)?.recipe.ingredients;
  const ingredients = foodAssigner(store)(draft.value.ingredients, before);
  const result = store.write({ command: 'recipe.update', by: ctx.by, at: ctx.now }, [
    put(id, expectedVersion, { ...draft.value, ingredients, id, status }),
    ...learnFoodVariants(store, corrections),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

const notesInput = z.strictObject({
  stepNotes: recipeDraftSchema.shape.stepNotes,
  kitchenNotes: recipeDraftSchema.shape.kitchenNotes.nullable(),
});

/**
 * Command `recipe.set-notes`: replaces only the cooking notes of a recipe, whatever its status (N1, ADR-020).
 * Empty lists and `kitchenNotes: null` remove the fields.
 */
export function setRecipeNotes(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: { version: number; stepNotes: unknown; kitchenNotes: unknown },
): CommandResult<{ version: number; tx: number }> {
  const notes = validate(notesInput, {
    stepNotes: input.stepNotes,
    kitchenNotes: input.kitchenNotes,
  });
  if (!notes.ok) return { ok: false, reason: 'invalid', findings: notes.findings };
  const stored = getRecipe(store, id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const { stepNotes, kitchenNotes } = notes.value;
  const recipe: Recipe = {
    ...withoutNotes(stored.recipe),
    ...(stepNotes !== undefined && stepNotes.length > 0 ? { stepNotes } : {}),
    ...(kitchenNotes !== null && kitchenNotes !== undefined ? { kitchenNotes } : {}),
  };
  const checked = validate(recipeSchema, recipe);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const result = store.write({ command: 'recipe.set-notes', by: ctx.by, at: ctx.now }, [
    put(id, input.version, recipe),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** Also deletes the ratings of the recipe in the same command, so that undo brings them back (M2). */
export function deleteRecipe(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ tx: number }> {
  if (store.get('recipe', id) === undefined) return { ok: false, reason: 'not-found' };
  const result = store.write({ command: 'recipe.delete', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'recipe', id, expectedVersion },
    ...ratingDeleteOps(store, { recipeId: id }),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

/** Sets `approved` and clears the review notes. */
export function approveRecipe(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ version: number; tx: number }> {
  const stored = store.get('recipe', id);
  if (stored === undefined) return { ok: false, reason: 'not-found' };
  const recipe = validate(recipeSchema, stored.data);
  if (!recipe.ok) return { ok: false, reason: 'invalid', findings: recipe.findings };
  const result = store.write({ command: 'recipe.approve', by: ctx.by, at: ctx.now }, [
    put(id, expectedVersion, { ...recipe.value, status: 'approved', reviewNotes: [] }),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** One command for every recipe in review without notes; writes nothing if there is none. */
export function approveAllWithoutNotes(
  store: DocumentStore,
  ctx: CommandContext,
): CommandResult<{ count: number; tx: number | null }> {
  const ops = readAllRecipes(store)
    .recipes.filter(({ recipe }) => recipe.status === 'review' && recipe.reviewNotes.length === 0)
    .map(({ recipe, version }) => put(recipe.id, version, { ...recipe, status: 'approved' }));
  if (ops.length === 0) return { ok: true, value: { count: 0, tx: null } };
  const result = store.write({ command: 'recipe.approve-clean', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { count: ops.length, tx: result.tx } };
}

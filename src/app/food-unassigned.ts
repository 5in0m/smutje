// "Noch zuordnen": ingredients without a food across all recipes, and one command that assigns a food to all of them (ADR-031, ADR-049).
import { MAX_UNASSIGNED } from '../domain/contract/foods.ts';
import { isHousehold } from '../domain/foods/household.ts';
import { buildFoodIndex, matchFood } from '../domain/foods/match.ts';
import { normalizeName } from '../domain/foods/normalize.ts';
import type { Ingredient, Recipe } from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getFood, learnFoodVariants, listFoods } from './foods.ts';
import { getRecipe, readAllRecipes } from './recipes.ts';
import { getSettings } from './settings.ts';

export interface RecipeRef {
  id: string;
  version: number;
}

export interface UnassignedEntry {
  text: string;
  recipes: number;
  ids: RecipeRef[];
}

const byText = (a: string, b: string): number => a.localeCompare(b, 'de');

/** The most frequent spelling; on a tie the alphabetically first one. */
function mostFrequent(spellings: ReadonlyMap<string, number>): string {
  let best = '';
  let bestCount = 0;
  for (const [text, count] of spellings) {
    if (count > bestCount || (count === bestCount && byText(text, best) < 0)) {
      best = text;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Ingredients without `foodId` of all valid recipes, grouped by normalized name; ignored texts and
 * texts that name a household article ("Backpapier", P29) are left out.
 */
export function listUnassigned(store: DocumentStore): UnassignedEntry[] {
  const ignored = new Set(getSettings(store).ignoredTerms ?? []);
  const household = buildFoodIndex(
    listFoods(store)
      .foods.map(({ food }) => food)
      .filter(isHousehold),
  );
  const groups = new Map<string, { spellings: Map<string, number>; ids: RecipeRef[] }>();
  for (const { recipe, version } of readAllRecipes(store).recipes) {
    for (const ingredient of recipe.ingredients) {
      if (ingredient.foodId !== undefined) continue;
      const key = normalizeName(ingredient.name);
      if (key === '' || ignored.has(key)) continue;
      if (matchFood(ingredient.name, household) !== undefined) continue;
      const group = groups.get(key) ?? { spellings: new Map<string, number>(), ids: [] };
      groups.set(key, group);
      const text = ingredient.name.trim();
      group.spellings.set(text, (group.spellings.get(text) ?? 0) + 1);
      if (!group.ids.some((ref) => ref.id === recipe.id))
        group.ids.push({ id: recipe.id, version });
    }
  }
  return [...groups.values()]
    .map(({ spellings, ids }) => ({ text: mostFrequent(spellings), recipes: ids.length, ids }))
    .sort((a, b) => b.recipes - a.recipes || byText(a.text, b.text))
    .slice(0, MAX_UNASSIGNED);
}

/**
 * Command `recipes.assign-food`: in every named recipe, every ingredient without a food whose
 * normalized name equals `text` gets `foodId`, and the spelling is remembered, in one command.
 * A version that differs writes nothing (conflict, "stale"); an unknown food is `not-found`.
 */
export function assignUnassigned(
  store: DocumentStore,
  ctx: CommandContext,
  input: { text: string; foodId: string; recipes: readonly RecipeRef[] },
): CommandResult<{ tx: number }> {
  if (getFood(store, input.foodId) === undefined) return { ok: false, reason: 'not-found' };
  const key = normalizeName(input.text);
  const ops: WriteOp[] = [];
  for (const ref of input.recipes) {
    const stored = getRecipe(store, ref.id);
    if (stored?.version !== ref.version) {
      return { ok: false, reason: 'conflict', actualVersion: stored?.version ?? null };
    }
    const open = (ingredient: Ingredient): boolean =>
      ingredient.foodId === undefined && normalizeName(ingredient.name) === key;
    if (!stored.recipe.ingredients.some(open)) continue;
    const ingredients = stored.recipe.ingredients.map((ingredient) =>
      open(ingredient) ? { ...ingredient, foodId: input.foodId } : ingredient,
    );
    const data: Recipe = { ...stored.recipe, ingredients };
    ops.push({ type: 'put', kind: 'recipe', id: ref.id, expectedVersion: ref.version, data });
  }
  if (ops.length === 0) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'text', code: 'nothing-to-assign' }],
    };
  }
  ops.push(...learnFoodVariants(store, [{ text: input.text, foodId: input.foodId }]));
  const result = store.write({ command: 'recipes.assign-food', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

// "Alles neu zuordnen": every recipe ingredient and pantry item matched again by learned spellings and rules, also assigned ones; pure (ADR-031, ADR-047).
import { locationFor } from '../model/pantry.ts';
import type { Food } from '../model/schema.ts';
import type { BackfillInput, BackfillPlan } from './backfill.ts';
import { recipeFoods } from './household.ts';
import { buildFoodIndex, matchFoodWithSource, type FoodIndex } from './match.ts';
import { normalizeName } from './normalize.ts';

function withFood<T extends { foodId?: string | undefined }>(
  value: T,
  foodId: string | undefined,
): T {
  const copy = { ...value };
  if (foodId === undefined) delete copy.foodId;
  else copy.foodId = foodId;
  return copy;
}

/**
 * Per text: ignored → no food; a learned spelling or rule match → that food; otherwise the current
 * food stays if it still exists. `assigned` in the result counts the ingredients whose `foodId`
 * changed, removals included. Pantry items with a product or a leftover are left out; an item
 * moves only when it lies where its old food belongs. Recipes match only foods without
 * `household`, so an ingredient loses a household article (P29); the pantry matches all. Order as given.
 */
export function planReassign(input: BackfillInput): BackfillPlan {
  const byId = new Map(input.foods.map((food) => [food.id, food]));
  const matcher = (
    foods: readonly Food[],
  ): ((name: string, current: string | undefined) => string | undefined) => {
    const index: FoodIndex = buildFoodIndex(foods);
    const known = new Set(foods.map((food) => food.id));
    return (name: string, current: string | undefined): string | undefined => {
      if (normalizeName(name) === '') return current;
      if (input.ignored.has(normalizeName(name))) return undefined;
      const matched = matchFoodWithSource(name, index)?.foodId;
      if (matched !== undefined) return matched;
      return current !== undefined && known.has(current) ? current : undefined;
    };
  };
  const nextFood = matcher(input.foods);
  const nextRecipeFood = matcher(recipeFoods(input.foods));

  const recipes: BackfillPlan['recipes'] = [];
  for (const { recipe, version } of input.recipes) {
    let assigned = 0;
    const ingredients = recipe.ingredients.map((ingredient) => {
      const next = nextRecipeFood(ingredient.name, ingredient.foodId);
      if (next === ingredient.foodId) return ingredient;
      assigned += 1;
      return withFood(ingredient, next);
    });
    if (assigned > 0) recipes.push({ recipe: { ...recipe, ingredients }, version, assigned });
  }

  const fallback = locationFor(undefined, input.locations);
  const pantry: BackfillPlan['pantry'] = [];
  for (const { item, version } of input.pantry) {
    if (item.productId !== undefined || item.leftover !== undefined) continue;
    const next = nextFood(item.name, item.foodId);
    if (next === item.foodId) continue;
    const old = byId.get(item.foodId ?? '');
    const from = old === undefined ? fallback : locationFor(old, input.locations);
    const fresh = byId.get(next ?? '');
    const to = fresh === undefined ? from : locationFor(fresh, input.locations);
    const moved = item.locationId === from && to !== from;
    const changed = withFood(item, next);
    pantry.push({
      item: moved ? { ...changed, locationId: to } : changed,
      version,
      moved,
    });
  }
  return { recipes, pantry };
}

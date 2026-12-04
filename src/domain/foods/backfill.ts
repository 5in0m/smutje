// "Zuordnung nachholen": which recipe ingredients and pantry items without a food get one, and which items move out of the default location; pure (ADR-031, P21).
import { locationFor } from '../model/pantry.ts';
import type { Food, PantryItem, Recipe } from '../model/schema.ts';
import { assignFoods } from './assign.ts';
import { recipeFoods } from './household.ts';
import { buildFoodIndex, matchFoodWithSource } from './match.ts';
import { normalizeName } from './normalize.ts';

export interface BackfillInput {
  recipes: readonly { recipe: Recipe; version: number }[];
  pantry: readonly { item: PantryItem; version: number }[];
  foods: readonly Food[];
  ignored: ReadonlySet<string>; // normalized texts of settings.ignoredTerms
  locations: readonly { id: string }[];
}

export interface BackfillPlan {
  recipes: { recipe: Recipe; version: number; assigned: number }[]; // changed ones only
  pantry: { item: PantryItem; version: number; moved: boolean }[]; // changed ones only
}

/**
 * Ingredients with a `foodId` stay as they are, even with an unknown food; the others go through
 * `assignFoods` with the recipe itself as the stored version, so an assigned ingredient of the
 * same name wins. Pantry items without a food get the matched one; an item in the location of an
 * item without food moves to the location of its food's aisle; leftovers (V9) stay as they are.
 * Recipes match only foods without `household` (P29); the pantry matches all.
 * Order as given.
 */
export function planBackfill(input: BackfillInput): BackfillPlan {
  const index = buildFoodIndex(input.foods);
  const forRecipes = recipeFoods(input.foods);
  const recipeIndex = buildFoodIndex(forRecipes);
  const recipeKnown = new Set(forRecipes.map((food) => food.id));
  const byId = new Map(input.foods.map((food) => [food.id, food]));
  const recipes: BackfillPlan['recipes'] = [];
  for (const { recipe, version } of input.recipes) {
    let assigned = 0;
    const ingredients = recipe.ingredients.map((ingredient) => {
      if (ingredient.foodId !== undefined) return ingredient;
      const [result = ingredient] = assignFoods(
        [ingredient],
        recipe.ingredients,
        recipeIndex,
        recipeKnown,
        input.ignored,
      );
      if (result.foodId !== undefined) assigned += 1;
      return result;
    });
    if (assigned > 0) recipes.push({ recipe: { ...recipe, ingredients }, version, assigned });
  }
  const fallback = locationFor(undefined, input.locations);
  const pantry: BackfillPlan['pantry'] = [];
  for (const { item, version } of input.pantry) {
    if (
      item.foodId !== undefined ||
      item.leftover !== undefined ||
      input.ignored.has(normalizeName(item.name))
    )
      continue;
    const food = byId.get(matchFoodWithSource(item.name, index)?.foodId ?? '');
    if (food === undefined) continue;
    const target = locationFor(food, input.locations);
    const moved = item.locationId === fallback && target !== fallback;
    const locationId = moved ? target : item.locationId;
    pantry.push({ item: { ...item, foodId: food.id, locationId }, version, moved });
  }
  return { recipes, pantry };
}

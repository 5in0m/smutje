// Pure functions on the recipe snapshot a device keeps; own writes change recipes and foods, never seq or stand (ADR-017, ADR-022).
import type { RecipeSnapshot } from '../../domain/contract/sync.ts';
import type { Food, Recipe } from '../../domain/model/schema.ts';
import { toRecipeSummary, type RecipeSummary } from '../../domain/model/recipe-summary.ts';

type Entry = RecipeSnapshot['recipes'][number];

/** Same order as on the server: title in German order, then id. */
const byTitleThenId = (a: Entry, b: Entry): number =>
  a.recipe.title.localeCompare(b.recipe.title, 'de') ||
  (a.recipe.id < b.recipe.id ? -1 : a.recipe.id > b.recipe.id ? 1 : 0);

export function summariesOf(snapshot: RecipeSnapshot): RecipeSummary[] {
  return snapshot.recipes.map(({ recipe, version }) => toRecipeSummary(recipe, version));
}

export function recipeOf(
  snapshot: RecipeSnapshot,
  id: string,
): { recipe: Recipe; version: number } | undefined {
  return snapshot.recipes.find((entry) => entry.recipe.id === id);
}

/** Inserts the recipe or replaces the one with the same id. */
export function withRecipe(
  snapshot: RecipeSnapshot,
  recipe: Recipe,
  version: number,
): RecipeSnapshot {
  const others = snapshot.recipes.filter((entry) => entry.recipe.id !== recipe.id);
  return { ...snapshot, recipes: [...others, { recipe, version }].sort(byTitleThenId) };
}

export function withoutRecipe(snapshot: RecipeSnapshot, id: string): RecipeSnapshot {
  return { ...snapshot, recipes: snapshot.recipes.filter((entry) => entry.recipe.id !== id) };
}

/** Replaces the food with the same id after an own change; an unknown id changes nothing. */
export function withFood(snapshot: RecipeSnapshot, food: Food): RecipeSnapshot {
  return {
    ...snapshot,
    foods: snapshot.foods.map((entry) => (entry.id === food.id ? food : entry)),
  };
}

/** Adds a food that was just created, or replaces the one with the same id. */
export function withNewFood(snapshot: RecipeSnapshot, food: Food): RecipeSnapshot {
  const others = snapshot.foods.filter((entry) => entry.id !== food.id);
  return { ...snapshot, foods: [...others, food] };
}

export function withoutFood(snapshot: RecipeSnapshot, id: string): RecipeSnapshot {
  return { ...snapshot, foods: snapshot.foods.filter((entry) => entry.id !== id) };
}

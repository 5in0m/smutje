// Seasonality and availability of catalog foods for a given day; the date is always a parameter (ADR-009, ADR-022).
import type { Food, Recipe } from '../model/schema.ts';

/** Month 1–12 of a `YYYY-MM-DD` date. */
export function monthOf(date: string): number {
  return Number(date.slice(5, 7));
}

export function inSeason(food: Food, date: string): boolean {
  return food.season.includes(monthOf(date));
}

/** True when the food can usually be bought in the month of `date` (ADR-022). */
export function isAvailable(food: Food, date: string): boolean {
  return food.available.includes(monthOf(date));
}

export function seasonalFoods(foods: readonly Food[], date: string): Food[] {
  return foods
    .filter((food) => inSeason(food, date))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Foods of the recipe's ingredients that are in season on `date`; each once, sorted by German name. Unknown or missing foodIds are ignored. */
export function seasonalIngredients(
  recipe: Pick<Recipe, 'ingredients'>,
  foods: readonly Food[],
  date: string,
): Food[] {
  const byId = new Map(foods.map((food) => [food.id, food]));
  const found = new Map<string, Food>();
  for (const { foodId } of recipe.ingredients) {
    const food = foodId === undefined ? undefined : byId.get(foodId);
    if (food !== undefined && inSeason(food, date)) found.set(food.id, food);
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

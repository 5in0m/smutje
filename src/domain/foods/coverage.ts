// Measures how many ingredient names of a recipe collection the foods recognize, for growing the catalog (P24).
import type { Food, RecipeDraft } from '../model/schema.ts';
import { recipeFoods } from './household.ts';
import { buildFoodIndex, matchFood } from './match.ts';

/** How many ingredient names of the recipes the foods recognize; stored `foodId`s and household articles (P29) are ignored. */
export function foodCoverage(
  recipes: readonly Pick<RecipeDraft, 'ingredients'>[],
  foods: readonly Food[],
): { recipes: number; ingredients: number; matched: number; percent: number } {
  const index = buildFoodIndex(recipeFoods(foods));
  let ingredients = 0;
  let matched = 0;
  for (const recipe of recipes) {
    for (const ingredient of recipe.ingredients) {
      ingredients += 1;
      if (matchFood(ingredient.name, index) !== undefined) matched += 1;
    }
  }
  const percent = ingredients === 0 ? 0 : Math.round((matched * 1000) / ingredients) / 10;
  return { recipes: recipes.length, ingredients, matched, percent };
}

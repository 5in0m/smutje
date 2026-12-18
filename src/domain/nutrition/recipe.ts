// Nutrients of a recipe: the sum over its ingredients and the share per portion (M13, ADR-060; amounts over convertFor, ADR-057).
import { measuresOf } from '../foods/measures.ts';
import { unitOf } from '../ingredients/unit-of.ts';
import {
  NUTRIENT_KEYS,
  nutrientsOf,
  nutrientsSourceOf,
  type NutrientsPer100g,
} from '../foods/nutrients/index.ts';
import { convertFor } from '../model/measure.ts';
import type { Food, Ingredient } from '../model/schema.ts';

export interface RecipeNutrition {
  total: NutrientsPer100g;
  missing: string[];
  /** At least one counted ingredient uses own or estimated values (M16, ADR-065). */
  own: boolean;
}

const zero = (): NutrientsPer100g => ({
  kcal: 0,
  protein: 0,
  fat: 0,
  satFat: 0,
  carbs: 0,
  sugar: 0,
  fiber: 0,
  salt: 0,
});

/** Sums the nutrients of ingredients with amount, food and values; grams over convertFor (ADR-057). Ingredients without amount ("Salz nach Geschmack") are left out, not missing. */
export function recipeNutrition(
  ingredients: readonly Ingredient[],
  foods: ReadonlyMap<string, Food>,
): RecipeNutrition {
  const total = zero();
  const missing: string[] = [];
  let own = false;
  for (const ingredient of ingredients) {
    if (ingredient.amount === undefined) continue;
    const food = ingredient.foodId === undefined ? undefined : foods.get(ingredient.foodId);
    const values = food === undefined ? undefined : nutrientsOf(food);
    // The unit as counted: a word in the name or the food's `bare`, else pieces (ADR-073).
    const measures = food === undefined ? undefined : measuresOf(food);
    const grams =
      measures === undefined
        ? undefined
        : convertFor(ingredient.amount, unitOf(ingredient, measures), 'g', measures);
    if (values === undefined || grams === undefined) {
      if (!missing.includes(ingredient.name)) missing.push(ingredient.name);
      continue;
    }
    if (food !== undefined && nutrientsSourceOf(food) === 'own') own = true;
    for (const key of NUTRIENT_KEYS) total[key] += (values[key] * grams) / 100;
  }
  return { total, missing, own };
}

/** The total divided by the number of portions. */
export function perPortion(total: NutrientsPer100g, portions: number): NutrientsPer100g {
  const result = zero();
  for (const key of NUTRIENT_KEYS) result[key] = total[key] / portions;
  return result;
}

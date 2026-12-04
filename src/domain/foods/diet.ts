// Combines food diets and checks them against a person's diet (ADR-009).
import type { Diet, FoodDiet } from '../model/schema.ts';

/** The strictest diet in the list wins: meat, then fish, then vegetarian; an empty list is vegan. */
export function combinedDiet(diets: readonly FoodDiet[]): FoodDiet {
  if (diets.includes('meat')) return 'meat';
  if (diets.includes('fish')) return 'fish';
  if (diets.includes('vegetarian')) return 'vegetarian';
  return 'vegan';
}

const allowed: Record<Diet, readonly FoodDiet[]> = {
  all: ['vegan', 'vegetarian', 'fish', 'meat'],
  pescetarian: ['vegan', 'vegetarian', 'fish'],
  vegetarian: ['vegan', 'vegetarian'],
  vegan: ['vegan'],
};

export function fitsDiet(food: FoodDiet, person: Diet): boolean {
  return allowed[person].includes(food);
}

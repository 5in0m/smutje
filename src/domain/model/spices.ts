// Which ingredients are spices the household always has, so that list, cooking and suggestions leave them out (M9, ADR-058).
import type { Food, Recipe } from './schema.ts';

/** A spice the household always has: the own choice, else the aisle „Gewürze“; fresh herbs never by default (ADR-058). */
export function isBasicSpice(food: Pick<Food, 'aisle' | 'basic'> | undefined): boolean {
  if (food === undefined) return false;
  return food.basic ?? food.aisle === 'gewuerze';
}

/** Whether an ingredient of this recipe is left out of list, cooking and suggestions. */
export function skipsSpice(
  recipe: Pick<Recipe, 'spicesBasic'>,
  food: Pick<Food, 'aisle' | 'basic'> | undefined,
): boolean {
  return recipe.spicesBasic !== false && isBasicSpice(food);
}

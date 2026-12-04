// Food matching of recipe ingredients on save: sent choice, then the stored version, then learned spellings and rules; never AI (ADR-031).
import type { Ingredient } from '../model/schema.ts';
import { matchFoodWithSource, type FoodIndex } from './match.ts';
import { normalizeName } from './normalize.ts';

/** The foods of `before` by normalized ingredient name; the first one wins. */
export function storedFoods(before: readonly Ingredient[] | undefined): Map<string, string> {
  const byName = new Map<string, string>();
  for (const ingredient of before ?? []) {
    const key = normalizeName(ingredient.name);
    if (ingredient.foodId !== undefined && !byName.has(key)) byName.set(key, ingredient.foodId);
  }
  return byName;
}

/**
 * Per ingredient: a sent `foodId` stays if it is known and drops out otherwise; without one, the
 * food of the same name in `before`, then `matchFoodWithSource`. A text in `ignored` gets neither
 * of the last two, but a sent choice always counts.
 */
export function assignFoods(
  ingredients: readonly Ingredient[],
  before: readonly Ingredient[] | undefined,
  index: FoodIndex,
  known: ReadonlySet<string>,
  ignored: ReadonlySet<string>,
): Ingredient[] {
  const stored = storedFoods(before);
  return ingredients.map((ingredient) => {
    const { foodId: sent, ...rest } = ingredient;
    if (sent !== undefined) return known.has(sent) ? ingredient : rest;
    const key = normalizeName(ingredient.name);
    if (ignored.has(key)) return rest;
    const previous = stored.get(key);
    const foodId =
      previous !== undefined && known.has(previous)
        ? previous
        : matchFoodWithSource(ingredient.name, index)?.foodId;
    return foodId === undefined ? rest : { ...rest, foodId };
  });
}

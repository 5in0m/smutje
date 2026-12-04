// Moving to household articles: drops their `foodId` from recipe ingredients once at start, in one undoable command (P29, ADR-049).
import { isHousehold } from '../domain/foods/household.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { readAllRecipes } from './recipes.ts';

/**
 * Command `foods.drop-household`: every ingredient whose food is a household article loses its
 * `foodId`, in all recipes at once. Writes nothing if there is none. Only counts come back.
 */
export function dropHouseholdFromRecipes(
  store: DocumentStore,
  ctx: CommandContext,
): { recipes: number; ingredients: number } {
  const household = new Set(
    listFoods(store)
      .foods.filter(({ food }) => isHousehold(food))
      .map(({ food }) => food.id),
  );
  let ingredients = 0;
  const ops: WriteOp[] = [];
  for (const { recipe, version } of readAllRecipes(store).recipes) {
    let dropped = 0;
    const next = recipe.ingredients.map((ingredient) => {
      if (ingredient.foodId === undefined || !household.has(ingredient.foodId)) return ingredient;
      dropped += 1;
      const copy = { ...ingredient };
      delete copy.foodId;
      return copy;
    });
    if (dropped === 0) continue;
    ingredients += dropped;
    const data = { ...recipe, ingredients: next };
    ops.push({ type: 'put', kind: 'recipe', id: recipe.id, expectedVersion: version, data });
  }
  if (ops.length === 0) return { recipes: 0, ingredients: 0 };
  const result = store.write({ command: 'foods.drop-household', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) throw new Error('foods.drop-household: a recipe changed while dropping');
  return { recipes: ops.length, ingredients };
}

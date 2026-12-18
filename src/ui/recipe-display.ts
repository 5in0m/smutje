// Amounts and grouping of a recipe for the view: persons or multiples (ARCHITECTURE.md §7, ADR-010).
import type { Ingredient, Recipe, Settings } from '../domain/model/schema.ts';
import { personFactor, scaleIngredients } from '../domain/model/scale.ts';
import { formatIngredientLine, type PieceName } from '../domain/ingredients/format-line.ts';

export const MIN_PERSONS = 1;
export const MAX_PERSONS = 100;
/** Steps of a fixed-size recipe: ½, 1, 1½, 2, 3, 4. */
export const MULTIPLES = [0.5, 1, 1.5, 2, 3, 4] as const;

export function clampPersons(persons: number): number {
  return Math.min(MAX_PERSONS, Math.max(MIN_PERSONS, Math.round(persons)));
}

/** The next multiple up (`+1`) or down (`-1`); stays at the ends. */
export function stepMultiple(current: number, direction: 1 | -1): number {
  const index = MULTIPLES.findIndex((value) => value === current);
  const start = index === -1 ? MULTIPLES.indexOf(1) : index;
  const next = Math.min(MULTIPLES.length - 1, Math.max(0, start + direction));
  return MULTIPLES[next] ?? 1;
}

/** Ingredients as shown: per person times `personFactor`, or fixed times the multiple. */
export function displayedIngredients(
  recipe: Recipe,
  scaling: Settings['scaling'],
  persons: number,
  multiple: number,
): Ingredient[] {
  const factor =
    recipe.basis.kind === 'person' ? personFactor(clampPersons(persons), scaling) : multiple;
  return scaleIngredients(recipe.ingredients, factor);
}

/** Amount and unit only, e.g. "1–2 EL"; empty without amount. */
export function amountText(ingredient: Ingredient, piece?: PieceName): string {
  if (ingredient.amount === undefined) return '';
  const bare: Ingredient = { amount: ingredient.amount, name: '' };
  if (ingredient.amountMax !== undefined) bare.amountMax = ingredient.amountMax;
  if (ingredient.unit !== undefined) bare.unit = ingredient.unit;
  return formatIngredientLine(bare, piece).trim();
}

export interface IngredientGroup {
  name: string | undefined;
  items: Ingredient[];
}

/** Consecutive ingredients of the same group form one block, in the stored order. */
export function groupIngredients(ingredients: readonly Ingredient[]): IngredientGroup[] {
  const groups: IngredientGroup[] = [];
  for (const ingredient of ingredients) {
    const last = groups.at(-1);
    if (last !== undefined && last.name === ingredient.group) last.items.push(ingredient);
    else groups.push({ name: ingredient.group, items: [ingredient] });
  }
  return groups;
}

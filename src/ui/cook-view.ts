// What the cook mode shows: ingredients grouped with their index into the recipe, the lines of „Nicht alles im Vorrat“, the names left unticked (P23, ADR-045).
import type { MissingIngredient } from '../domain/model/cooking.ts';
import type { Ingredient } from '../domain/model/schema.ts';
import { de, fill } from './i18n/de.ts';
import { amountText } from './recipe-display.ts';

export interface IndexedGroup {
  name: string | undefined;
  items: { index: number; ingredient: Ingredient }[];
}

/** Consecutive ingredients of the same group form one block; each keeps its index for the ticks. */
export function indexedGroups(ingredients: readonly Ingredient[]): IndexedGroup[] {
  const groups: IndexedGroup[] = [];
  for (const [index, ingredient] of ingredients.entries()) {
    const last = groups.at(-1);
    if (last !== undefined && last.name === ingredient.group)
      last.items.push({ index, ingredient });
    else groups.push({ name: ingredient.group, items: [{ index, ingredient }] });
  }
  return groups;
}

/** One line of the check before cooking. */
export function missingText(missing: MissingIngredient): string {
  const { name } = missing;
  if (missing.reason === 'no-food' || missing.short === undefined) {
    return fill(de.cook.checkNoFood, { name });
  }
  const menge = amountText({
    name: '-',
    amount: missing.short.amount,
    ...(missing.short.unit === undefined ? {} : { unit: missing.short.unit }),
  });
  return fill(missing.reason === 'short' ? de.cook.checkShort : de.cook.checkNone, {
    name,
    menge,
  });
}

/** Names of the ingredients not ticked, in recipe order. */
export function uncheckedNames(
  ingredients: readonly Ingredient[],
  checked: readonly number[],
): string[] {
  const ticked = new Set(checked);
  return ingredients.flatMap((ingredient, index) => (ticked.has(index) ? [] : [ingredient.name]));
}

/** „für 1 Person“ or „für {n} Personen“. */
export function forPersonsText(n: number): string {
  return n === 1 ? de.cook.forOnePerson : fill(de.cook.forPersons, { n });
}

/** Local time `HH:MM` of `date`, for the meal of a recipe cooked off the plan. */
export function clockTime(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

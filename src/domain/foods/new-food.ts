// Name of a new food prefilled from an ingredient of the import preview (ADR-031).
import { MAX_FOOD_NAME } from '../ai/food-task.ts';

/** Trimmed, single spaces, first letter upper case, at most 60 characters. */
export function foodNameFromIngredient(text: string): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  return (clean.charAt(0).toLocaleUpperCase('de') + clean.slice(1)).slice(0, MAX_FOOD_NAME).trim();
}

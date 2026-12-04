// Formats nutrient values for display: kcal whole, grams with one decimal below 10 g, else whole (M13, ADR-060).
import { NUTRIENT_KEYS, type NutrientsPer100g } from '../domain/foods/nutrients/index.ts';

/** `kcal` rounds to whole numbers; grams to one decimal under 10 g (German comma), else to whole numbers. */
export function formatNutrient(value: number, kind: 'kcal' | 'g'): string {
  const tenth = Math.round(value * 10) / 10;
  if (kind === 'kcal' || tenth >= 10) return String(Math.round(value));
  return tenth.toFixed(1).replace('.', ',');
}

/** The placeholders of `nutritionPortion` and `nutritionWhole`. */
export function nutritionValues(n: NutrientsPer100g): Record<string, string> {
  const values: Record<string, string> = {};
  for (const key of NUTRIENT_KEYS)
    values[key] = formatNutrient(n[key], key === 'kcal' ? 'kcal' : 'g');
  return values;
}

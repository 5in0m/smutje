// Nutrients per 100 g of a catalog food, from the BLS 4.0 (P40, M11, ADR-060).

/** Grams per 100 g, except `kcal`. `salt` = sodium × 2.5. */
export interface NutrientsPer100g {
  kcal: number;
  protein: number;
  fat: number;
  satFat: number;
  carbs: number;
  sugar: number;
  fiber: number;
  salt: number;
}

export const NUTRIENT_KEYS = [
  'kcal',
  'protein',
  'fat',
  'satFat',
  'carbs',
  'sugar',
  'fiber',
  'salt',
] as const;

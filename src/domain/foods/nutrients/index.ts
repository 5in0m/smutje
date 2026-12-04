// Nutrients per 100 g of a food: its own values, else the catalog lookup by food id; household articles and the household's own foods have none (M11, ADR-060).
import type { Food } from '../../model/schema.ts';
import { NUTRIENTS } from './values.ts';
import type { NutrientsPer100g } from './types.ts';

export type { NutrientsPer100g } from './types.ts';
export { NUTRIENT_KEYS } from './types.ts';

type NutrientFood = Pick<Food, 'id' | 'household' | 'nutrients'>;

/** Values per 100 g: the food's own (M16, ADR-065) before the BLS 4.0 of a catalog food; `undefined` for a household article or a food without either. */
export function nutrientsOf(food: NutrientFood): NutrientsPer100g | undefined {
  if (food.household === true) return undefined;
  return food.nutrients ?? NUTRIENTS[food.id];
}

/** Where `nutrientsOf` takes the values from. */
export function nutrientsSourceOf(food: NutrientFood): 'own' | 'bls' | undefined {
  if (food.household === true) return undefined;
  if (food.nutrients !== undefined) return 'own';
  return NUTRIENTS[food.id] === undefined ? undefined : 'bls';
}

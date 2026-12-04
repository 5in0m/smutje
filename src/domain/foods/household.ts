// Household articles (Drogerie, Haushalt, Garten): foods with `household: true` that recipes, AI and MCP never see (P29, ADR-049).
import { year } from './catalog/year.ts';

/** The aisles a household article may lie in; `sonstiges` is the fallback for unknown things. */
export const HOUSEHOLD_AISLES = ['drogerie', 'haushalt', 'garten', 'sonstiges'] as const;

export function isHousehold(food: { household?: true | undefined }): boolean {
  return food.household === true;
}

/** Foods a recipe may name: all without `household`. Order as given. */
export function recipeFoods<T extends { household?: true | undefined }>(foods: readonly T[]): T[] {
  return foods.filter((food) => !isHousehold(food));
}

/** Items (pantry, shopping lines) without those whose `foodId` is a household article. Order as given. */
export function withoutHousehold<T extends { foodId?: string | undefined }>(
  items: readonly T[],
  foods: readonly { id: string; household?: true | undefined }[],
): T[] {
  const ids = new Set(foods.filter(isHousehold).map((food) => food.id));
  return items.filter((item) => item.foodId === undefined || !ids.has(item.foodId));
}

/** The fields a household article does not use, filled the same way everywhere. */
export function householdDefaults(): { season: []; available: number[]; diet: 'vegan' } {
  return { season: [], available: year(), diet: 'vegan' };
}

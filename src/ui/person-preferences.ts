// Lists of the preferences page: foods to pick by search, names of the chosen ones (M1, P9).
import type { Food } from '../domain/model/schema.ts';
import { filterFoods } from './food-list.ts';

export const MAX_CHOICES = 8;

/** Foods whose name or spellings contain the query, without the chosen ones; nothing for an empty query. */
export function foodChoices(
  foods: readonly Food[],
  query: string,
  chosen: readonly string[],
): Food[] {
  if (query.trim() === '') return [];
  // The date only matters for season filters, which are off here.
  const found = filterFoods(foods, { query, aisle: '', season: false, unavailable: false }, '');
  return found.filter((food) => !chosen.includes(food.id)).slice(0, MAX_CHOICES);
}

/** Heading of a section: the title, with the count in brackets when something is chosen (U26). */
export function sectionTitle(title: string, count: number): string {
  return count === 0 ? title : `${title} (${String(count)})`;
}

/** The name on the device, else the id (a food the device does not know yet). */
export function foodName(foods: readonly Food[], id: string): string {
  return foods.find((food) => food.id === id)?.name ?? id;
}

// What „Heute“ shows: the next entry to cook from today's plan, by the meal one cooks for now (P23, step U3).
import { mealAt } from '../domain/model/meal-time.ts';
import { toCook } from '../domain/model/prepared.ts';
import type { Meal, PlanEntry } from '../domain/model/schema.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** Entries without a time come after those with one in the same meal. */
const LATE = '99:99';

/**
 * The first entry still to cook (not cooked, not prepared) and with a recipe whose meal is the one of `time` (HH:MM) or later, in the
 * order of the settings; within a meal the entry's time, then the id decide. Else `undefined`.
 */
export function nextEntry(
  entries: readonly PlanEntry[],
  meals: readonly Meal[],
  time: string,
): PlanEntry | undefined {
  const order = meals.map((meal) => meal.id);
  const index = (id: string): number => {
    const found = order.indexOf(id);
    return found < 0 ? order.length : found;
  };
  const from = index(mealAt(meals, time));
  return entries
    .filter((e) => toCook(e) && e.recipeId !== undefined && index(e.mealId) >= from)
    .sort(
      (a, b) =>
        index(a.mealId) - index(b.mealId) ||
        compareText(a.time ?? LATE, b.time ?? LATE) ||
        compareText(a.id, b.id),
    )[0];
}

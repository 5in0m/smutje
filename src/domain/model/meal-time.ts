// Times of a meal: minutes of its window, defaults of a new plan entry, minutes to cook per weekday, a recipe's time (M1, P9).
import type { Meal, RecipeDraft } from './schema.ts';
import { weekdayOf } from './week.ts';

const MIN_ENTRY_MINUTES = 5;

const minutesOf = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** Minutes from `from` to `to` on the same day ("HH:MM"). */
export function minutesBetween(from: string, to: string): number {
  return minutesOf(to) - minutesOf(from);
}

/** Time and duration of a new entry from the meal's window; empty without `from` or `to`. */
export function entryDefaults(meal: Meal): { time?: string; minutes?: number } {
  if (meal.from === undefined || meal.to === undefined) return {};
  return {
    time: meal.from,
    minutes: Math.max(MIN_ENTRY_MINUTES, minutesBetween(meal.from, meal.to)),
  };
}

/** Minutes to cook for the meal on `date`; `undefined` = no limit, 0 = no cooking that day. */
export function cookMinutesOn(meal: Meal, date: string): number | undefined {
  return meal.cookMinutes?.[weekdayOf(date) - 1];
}

/** The meal one cooks for at `time` (HH:MM, local): the one whose window holds the time, else the next, else the last; without times the first (P23). */
export function mealAt(meals: readonly Meal[], time: string): string {
  const now = minutesOf(time);
  const timed = meals.flatMap((meal) =>
    meal.from === undefined
      ? []
      : [
          {
            id: meal.id,
            from: minutesOf(meal.from),
            end: minutesOf(meal.latest ?? meal.to ?? meal.from),
          },
        ],
  );
  const holding = timed.find((meal) => meal.from <= now && now <= meal.end);
  if (holding !== undefined) return holding.id;
  const upcoming = timed.filter((meal) => meal.from > now);
  if (upcoming.length > 0) return upcoming.reduce((a, b) => (b.from < a.from ? b : a)).id;
  if (timed.length > 0) return timed.reduce((a, b) => (b.from > a.from ? b : a)).id;
  return meals[0]?.id ?? '';
}

/** `totalMinutes`, else preparation plus cooking if at least one is given, else `undefined`. */
export function recipeMinutes(
  recipe: Pick<RecipeDraft, 'totalMinutes' | 'prepMinutes' | 'cookMinutes'>,
): number | undefined {
  if (recipe.totalMinutes !== undefined) return recipe.totalMinutes;
  if (recipe.prepMinutes === undefined && recipe.cookMinutes === undefined) return undefined;
  return (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
}

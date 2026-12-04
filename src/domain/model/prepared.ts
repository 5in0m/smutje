// „Vorgekocht“: where a prepared dish goes, how long it keeps, and whether a plan entry is still to cook; pure, today is a parameter (J4, ADR-064).
import type { PantryItem, PlanEntry, Recipe, Settings } from './schema.ts';
import { addDays } from './week.ts';

export const FREEZER_ID = 'tiefkuehler';

type Keeping = Pick<Settings, 'leftoverDays' | 'frozenDays'>;

/** The day a prepared dish keeps until: in the freezer `frozenDays`, anywhere else `leftoverDays`. */
export function preparedBestBefore(today: string, locationId: string, settings: Keeping): string {
  return addDays(today, locationId === FREEZER_ID ? settings.frozenDays : settings.leftoverDays);
}

/** The pantry item of a prepared dish, like a leftover (V9) with its own name and place. */
export function preparedItem(
  recipe: Pick<Recipe, 'id' | 'title'>,
  portions: number,
  today: string,
  locationId: string,
  settings: Keeping,
): Omit<PantryItem, 'id'> {
  return {
    name: `Vorgekocht: ${recipe.title}`.slice(0, 200),
    locationId,
    bestBefore: preparedBestBefore(today, locationId, settings),
    leftover: { recipeId: recipe.id, portions },
  };
}

/** Prepared and not yet eaten: the plan shows „Bereit“. */
export function isReady(entry: Pick<PlanEntry, 'cooked' | 'prepared'>): boolean {
  return !entry.cooked && entry.prepared !== undefined;
}

/** Still to cook and to shop for: neither cooked nor prepared. */
export function toCook(entry: Pick<PlanEntry, 'cooked' | 'prepared'>): boolean {
  return !entry.cooked && entry.prepared === undefined;
}

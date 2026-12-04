// Plan facts per recipe: upcoming dates, planned ids, last cooked date (ARCHITECTURE.md §5, ADR-017).
import type { PlanEntry } from './schema.ts';

export interface RecipePlanInfo {
  upcoming: PlanEntry[];
  lastCooked?: string;
}

/** Entries of the recipe from today on that are not cooked, in the order given (the snapshot is sorted by date, meal, id); the latest date of a cooked entry. */
export function recipePlanInfo(
  entries: readonly PlanEntry[],
  recipeId: string,
  today: string,
): RecipePlanInfo {
  const own = entries.filter((entry) => entry.recipeId === recipeId);
  const upcoming = own.filter((entry) => !entry.cooked && entry.date >= today);
  const lastCooked = lastCookedByRecipe(own).get(recipeId);
  return lastCooked === undefined ? { upcoming } : { upcoming, lastCooked };
}

/** Ids of recipes with at least one entry from today on that is not cooked. */
export function plannedRecipeIds(entries: readonly PlanEntry[], today: string): Set<string> {
  const ids = new Set<string>();
  for (const entry of entries) {
    if (entry.recipeId !== undefined && !entry.cooked && entry.date >= today) {
      ids.add(entry.recipeId);
    }
  }
  return ids;
}

/** Per recipe the latest date of a cooked entry. */
export function lastCookedByRecipe(entries: readonly PlanEntry[]): Map<string, string> {
  const latest = new Map<string, string>();
  for (const entry of entries) {
    if (entry.recipeId === undefined || !entry.cooked) continue;
    const known = latest.get(entry.recipeId);
    if (known === undefined || entry.date > known) latest.set(entry.recipeId, entry.date);
  }
  return latest;
}

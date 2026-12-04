// Search, filter, sort and summary line of the recipe list, incl. „Sofort bereit“ (U27, ARCHITECTURE.md §8, ADR-010, ADR-064).
import type { FavoritePerson } from '../domain/contract/ratings.ts';
import type { RecipeSummaryResponse } from '../domain/contract/recipes.ts';
import type { PantryItem, RecipeBasis } from '../domain/model/schema.ts';
import { formatAmount } from '../domain/ingredients/format-line.ts';
import { de, fill } from './i18n/de.ts';
import { cookedDateLabel } from './recipe-plan-info.ts';

export interface ListFilter {
  review: boolean;
  inPlan: boolean;
  notPlanned: boolean;
  season: boolean;
  favorites: boolean;
  /** Leftovers or prepared dishes of the recipe are in the pantry (U27). */
  ready: boolean;
}
export const NO_FILTER: ListFilter = {
  review: false,
  inPlan: false,
  notPlanned: false,
  season: false,
  favorites: false,
  ready: false,
};
export type ListSort = 'alpha' | 'longAgo' | 'season';
export const LIST_SORTS: readonly ListSort[] = ['alpha', 'longAgo', 'season'];

/** What the plan and the season say about the recipes, read on the device. */
export interface ListContext {
  planned: ReadonlySet<string>;
  seasonCount: ReadonlyMap<string, number>;
  lastCooked: ReadonlyMap<string, string>;
  /** Per recipe the people who love it (U6); a recipe without people is not in the map. */
  fans: ReadonlyMap<string, readonly FavoritePerson[]>;
  /** Per recipe the leftovers and prepared dishes on the device, the one that keeps shortest first (U27). */
  ready: ReadonlyMap<string, readonly ReadyDish[]>;
}

export interface ReadyDish {
  portions: number;
  locationName: string;
  bestBefore?: string;
}

/** Leftovers and prepared dishes on the device by recipe, the one that keeps shortest first (U27). */
export function readyDishes(
  items: readonly PantryItem[],
  locations: readonly { id: string; name: string }[],
): Map<string, ReadyDish[]> {
  const names = new Map(locations.map((location) => [location.id, location.name]));
  const result = new Map<string, ReadyDish[]>();
  for (const item of items) {
    if (item.leftover === undefined) continue;
    const dish: ReadyDish = {
      portions: item.leftover.portions,
      locationName: names.get(item.locationId) ?? item.locationId,
      ...(item.bestBefore === undefined ? {} : { bestBefore: item.bestBefore }),
    };
    const list = result.get(item.leftover.recipeId) ?? [];
    list.push(dish);
    result.set(item.leftover.recipeId, list);
  }
  for (const list of result.values()) {
    // No date keeps longest: last.
    list.sort((a, b) => (a.bestBefore ?? '9999').localeCompare(b.bestBefore ?? '9999'));
  }
  return result;
}

/** "Bereit: 3 Portionen im Tiefkühler, bis 02.04.2027" for the first dish. */
export function readyLine(dish: ReadyDish): string {
  const base = fill(dish.portions === 1 ? de.recipes.readyLineOne : de.recipes.readyLine, {
    n: dish.portions,
    ort: dish.locationName,
  });
  return dish.bestBefore === undefined
    ? base
    : `${base}, ${fill(de.recipes.readyUntil, { datum: cookedDateLabel(dish.bestBefore) })}`;
}

/** Every active filter must hold (AND); `matches` is the search (`recipeMatches`, U7). */
export function filterRecipes(
  recipes: readonly RecipeSummaryResponse[],
  matches: (id: string) => boolean,
  filter: ListFilter,
  context: ListContext,
): RecipeSummaryResponse[] {
  return recipes.filter((recipe) => {
    if (filter.review && recipe.status !== 'review') return false;
    const planned = context.planned.has(recipe.id);
    if (filter.inPlan && !planned) return false;
    if (filter.notPlanned && planned) return false;
    if (filter.season && (context.seasonCount.get(recipe.id) ?? 0) === 0) return false;
    if (filter.favorites && (context.fans.get(recipe.id)?.length ?? 0) === 0) return false;
    if (filter.ready && (context.ready.get(recipe.id)?.length ?? 0) === 0) return false;
    return matches(recipe.id);
  });
}

/** `inPlan` and `notPlanned` exclude each other: switching one on switches the other off. */
export function toggleFilter(filter: ListFilter, key: keyof ListFilter): ListFilter {
  const on = !filter[key];
  const next = { ...filter, [key]: on };
  if (on && key === 'inPlan') next.notPlanned = false;
  if (on && key === 'notPlanned') next.inPlan = false;
  return next;
}

export function sameFilter(a: ListFilter, b: ListFilter): boolean {
  return (
    a.review === b.review &&
    a.inPlan === b.inPlan &&
    a.notPlanned === b.notPlanned &&
    a.season === b.season &&
    a.favorites === b.favorites &&
    a.ready === b.ready
  );
}

export function isNoFilter(filter: ListFilter): boolean {
  return (
    !filter.review &&
    !filter.inPlan &&
    !filter.notPlanned &&
    !filter.season &&
    !filter.favorites &&
    !filter.ready
  );
}

const byTitle = (a: RecipeSummaryResponse, b: RecipeSummaryResponse): number =>
  a.title.localeCompare(b.title, 'de') || a.id.localeCompare(b.id);

/** alpha: title (de), then id; longAgo: never cooked first, then oldest date, then title; season: more seasonal ingredients first, then title. */
export function sortRecipes(
  recipes: readonly RecipeSummaryResponse[],
  sort: ListSort,
  context: ListContext,
): RecipeSummaryResponse[] {
  const list = [...recipes];
  if (sort === 'longAgo') {
    return list.sort((a, b) => {
      const left = context.lastCooked.get(a.id) ?? '';
      const right = context.lastCooked.get(b.id) ?? '';
      return left.localeCompare(right) || byTitle(a, b);
    });
  }
  if (sort === 'season') {
    return list.sort(
      (a, b) =>
        (context.seasonCount.get(b.id) ?? 0) - (context.seasonCount.get(a.id) ?? 0) ||
        byTitle(a, b),
    );
  }
  return list.sort(byTitle);
}

/** First letter for the headings: folded (Ä → A), A–Z; anything else „#“. */
export function letterOf(title: string): string {
  const first = title.trim().normalize('NFD').charAt(0).toUpperCase();
  return first >= 'A' && first <= 'Z' ? first : '#';
}

export function basisLabel(basis: RecipeBasis): string {
  return basis.kind === 'person'
    ? de.recipes.perPerson
    : fill(de.recipes.fixed, { amount: formatAmount(basis.amount), unit: basis.unit });
}

/** "je Person · 30 Min. · Suppe, schnell" */
export function summaryLine(recipe: RecipeSummaryResponse): string {
  const parts = [basisLabel(recipe.basis)];
  if (recipe.totalMinutes !== undefined) {
    parts.push(fill(de.recipes.minutes, { count: recipe.totalMinutes }));
  }
  if (recipe.tags.length > 0) parts.push(recipe.tags.join(', '));
  return parts.join(' · ');
}

/** "♥ Anna · ★★★ Ben"; somebody with both becomes "♥★★★ Anna" (U6). */
export function fansText(people: readonly FavoritePerson[]): string {
  return people
    .map((person) => `${person.heart ? '♥' : ''}${person.threeStars ? '★★★' : ''} ${person.name}`)
    .join(' · ');
}

/** "Lieblingsrezept von Anna, Lieblingsessen von Ben"; somebody with both becomes "Lieblingsrezept und Lieblingsessen von Anna". */
export function fansLabel(people: readonly FavoritePerson[]): string {
  const { heart, threeStars, both, of } = de.recipes.fans;
  return people
    .map((person) =>
      fill(of, {
        what: person.heart && person.threeStars ? both : person.heart ? heart : threeStars,
        name: person.name,
      }),
    )
    .join(', ');
}

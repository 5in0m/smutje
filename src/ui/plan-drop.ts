// Pure helpers for dragging a recipe onto a meal of the week plan, Zentrale only (step U25).
import { fold } from '../domain/model/recipe-search.ts';
import type { Recipe } from '../domain/model/schema.ts';

export const RECIPE_MIME = 'application/x-smutje-recipe';

/** Titles containing every word of the query (case and umlauts folded as in the recipe search); approved ones first, then by title. */
export function recipeHits(recipes: readonly Recipe[], query: string, limit = 50): Recipe[] {
  const words = fold(query)
    .split(' ')
    .filter((word) => word !== '');
  return recipes
    .filter((recipe) => {
      const title = fold(recipe.title);
      return words.every((word) => title.includes(word));
    })
    .sort(
      (a, b) =>
        Number(b.status === 'approved') - Number(a.status === 'approved') ||
        a.title.localeCompare(b.title, 'de') ||
        a.id.localeCompare(b.id),
    )
    .slice(0, limit);
}

interface Closest {
  closest: (selector: string) => Closest | null;
  getAttribute: (name: string) => string | null;
}

/** Day (nearest `[data-day]`) and meal (nearest `[data-meal]`) under the pointer; `undefined` outside a cell. */
export function dropTarget(el: Closest | null): { date: string; mealId: string } | undefined {
  const node = el;
  const date = node?.closest('[data-day]')?.getAttribute('data-day');
  const mealId = node?.closest('[data-meal]')?.getAttribute('data-meal');
  return date && mealId ? { date, mealId } : undefined;
}

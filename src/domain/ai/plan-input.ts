// What „Frag Smutje“ sends to the AI: candidates chosen without AI, foods that expire soon, leftovers and the season – names and titles only, never persons, amounts, prices or preferences; pure (M6, ADR-039).
import { seasonalFoods } from '../foods/season.ts';
import { recipeMinutes } from '../model/meal-time.ts';
import { daysUntil } from '../model/pantry.ts';
import type { Food, Meal, PantryItem, Recipe } from '../model/schema.ts';
import type { Score } from '../planner/types.ts';

export const MAX_AI_CANDIDATES = 50;
export const MAX_SEASON_NAMES = 30;
export const MAX_EXPIRING = 30;
export const MAX_LEFTOVERS = 20;
export const WISH_MAX = 500;

export interface PlanWishInput {
  wish: string;
  today: string;
  slots: { date: string; mealId: string; mealName: string }[];
  candidates: { id: string; title: string; tags: string[]; minutes: number | null }[];
  /** Names of the foods, no amounts. */
  expiring: { food: string; date: string }[];
  leftovers: { title: string; date: string }[];
  inSeason: string[];
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The recipes Smutje would plan itself: not blocked at any of the places (scored in mode `auto`),
 * the best `max` by their highest points; ties by the order of the first place's ranking, then id.
 */
export function pickCandidates(
  perSlot: readonly (readonly Score[])[],
  max = MAX_AI_CANDIDATES,
): string[] {
  const [first] = perSlot;
  if (first === undefined) return [];
  const blocked = new Set(
    perSlot.flatMap((scores) =>
      scores.flatMap((score) => (score.blocks.length > 0 ? [score.recipeId] : [])),
    ),
  );
  const best = new Map<string, number>();
  for (const scores of perSlot) {
    for (const score of scores) {
      if (blocked.has(score.recipeId)) continue;
      best.set(score.recipeId, Math.max(best.get(score.recipeId) ?? -Infinity, score.points));
    }
  }
  const order = new Map(first.map((score, index) => [score.recipeId, index]));
  return [...best.entries()]
    .sort(
      ([a, pa], [b, pb]) =>
        pb - pa || (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) || compareText(a, b),
    )
    .slice(0, max)
    .map(([id]) => id);
}

/** Pantry items (no leftovers) that expire within `soonDays`, by date; the food's name, else the item's. */
export function expiringFoods(
  pantry: readonly PantryItem[],
  foods: ReadonlyMap<string, Food>,
  today: string,
  soonDays: number,
): { food: string; date: string }[] {
  const seen = new Set<string>();
  return pantry
    .flatMap((item) =>
      item.leftover === undefined &&
      item.bestBefore !== undefined &&
      daysUntil(item.bestBefore, today) <= soonDays
        ? [
            {
              food:
                (item.foodId === undefined ? undefined : foods.get(item.foodId)?.name) ?? item.name,
              date: item.bestBefore,
            },
          ]
        : [],
    )
    .sort((a, b) => compareText(a.date, b.date) || a.food.localeCompare(b.food, 'de'))
    .filter(({ food }) => (seen.has(food) ? false : (seen.add(food), true)))
    .slice(0, MAX_EXPIRING);
}

/** Leftovers still good today, by date: the recipe's title, else the item's name; no portions. */
export function leftoverTitles(
  pantry: readonly PantryItem[],
  titles: ReadonlyMap<string, string>,
  today: string,
): { title: string; date: string }[] {
  return pantry
    .flatMap((item) =>
      item.leftover !== undefined && item.bestBefore !== undefined && item.bestBefore >= today
        ? [{ title: titles.get(item.leftover.recipeId) ?? item.name, date: item.bestBefore }]
        : [],
    )
    .sort((a, b) => compareText(a.date, b.date) || a.title.localeCompare(b.title, 'de'))
    .slice(0, MAX_LEFTOVERS);
}

/** Everything the task gets; nothing else of the household reaches it. */
export function planWishInput(input: {
  wish: string;
  today: string;
  slots: readonly { date: string; mealId: string }[];
  meals: readonly Meal[];
  recipes: readonly Recipe[];
  perSlot: readonly (readonly Score[])[];
  pantry: readonly PantryItem[];
  foods: readonly Food[];
  soonDays: number;
}): PlanWishInput {
  const recipes = new Map(input.recipes.map((recipe) => [recipe.id, recipe]));
  const foods = new Map(input.foods.map((food) => [food.id, food]));
  const titles = new Map(input.recipes.map((recipe) => [recipe.id, recipe.title]));
  return {
    wish: input.wish.trim().slice(0, WISH_MAX),
    today: input.today,
    slots: input.slots.map(({ date, mealId }) => ({
      date,
      mealId,
      mealName: input.meals.find((meal) => meal.id === mealId)?.name ?? mealId,
    })),
    candidates: pickCandidates(input.perSlot).flatMap((id) => {
      const recipe = recipes.get(id);
      return recipe === undefined
        ? []
        : [
            {
              id,
              title: recipe.title,
              tags: [...recipe.tags],
              minutes: recipeMinutes(recipe) ?? null,
            },
          ];
    }),
    expiring: expiringFoods(input.pantry, foods, input.today, input.soonDays),
    leftovers: leftoverTitles(input.pantry, titles, input.today),
    inSeason: seasonalFoods(input.foods, input.today)
      .slice(0, MAX_SEASON_NAMES)
      .map((food) => food.name),
  };
}

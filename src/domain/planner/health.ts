// Health rules of the week after the DGE: what a recipe brings, dishes per week, reasons with points; pure, the date is a parameter (P30, ADR-051).
import { foodGroupOf } from '../foods/group.ts';
import type { Food, FoodGroup, Ingredient, Recipe, Settings } from '../model/schema.ts';
import { convert } from '../model/units.ts';
import { weekDays } from '../model/week.ts';
import type { Reason, RecipeHealth, WeekCount } from './types.ts';

export type { RecipeHealth, WeekCount } from './types.ts';

export const MAIN_GROUPS = [
  'gemuese',
  'obst',
  'huelsenfruechte',
  'nuesse',
  'kartoffeln',
  'getreide',
  'vollkorn',
  'milch',
  'eier',
  'fisch',
  'fleisch',
  'wurst',
] as const;
export const VEG_GROUPS = ['gemuese', 'obst', 'huelsenfruechte'] as const;

const isIn = (list: readonly FoodGroup[], group: FoodGroup): boolean => list.includes(group);

/** An ingredient counts unless its amount is known in grams and below `minGrams` (per person). */
function counts(recipe: Recipe, ingredient: Ingredient, minGrams: number): boolean {
  if (recipe.basis.kind === 'fixed') return true;
  if (ingredient.amount === undefined || ingredient.unit === undefined) return true;
  const grams = convert(ingredient.amount, ingredient.unit, 'g');
  return grams === undefined || grams >= minGrams;
}

export function recipeHealth(
  recipe: Recipe,
  foods: ReadonlyMap<string, Food>,
  minGrams: number,
): RecipeHealth {
  const health: RecipeHealth = {
    meat: false,
    fish: false,
    legumes: false,
    veg: 0,
    main: 0,
    wholegrain: undefined,
  };
  const seen = new Set<string>();
  for (const ingredient of recipe.ingredients) {
    const food = ingredient.foodId === undefined ? undefined : foods.get(ingredient.foodId);
    if (food === undefined) continue;
    const group = foodGroupOf(food);
    if (counts(recipe, ingredient, minGrams)) {
      if (group === 'fleisch' || group === 'wurst') health.meat = true;
      if (group === 'fisch') health.fish = true;
      if (group === 'huelsenfruechte') health.legumes = true;
    }
    if (group === 'vollkorn') health.wholegrain ??= food.name;
    if (seen.has(food.id)) continue;
    seen.add(food.id);
    if (isIn(MAIN_GROUPS, group)) health.main += 1;
    if (isIn(VEG_GROUPS, group)) health.veg += 1;
  }
  return health;
}

/** First and last day of the plan week that contains `date`. */
export function weekOf(date: string, weekStart: number): { from: string; to: string } {
  const days = weekDays(date, weekStart);
  return { from: days[0] ?? date, to: days[6] ?? date };
}

export interface WeekInput {
  entries: readonly { id?: string | undefined; date: string; recipeId?: string | undefined }[];
  recipes: ReadonlyMap<string, Recipe>;
  foods: ReadonlyMap<string, Food>;
  settings: Settings;
  date: string;
}

/** Dishes of the week of `date`; leftovers, entries without recipe and unknown recipes do not count. */
export function countWeek(input: WeekInput & { exceptId?: string | undefined }): WeekCount {
  const { from, to } = weekOf(input.date, input.settings.weekStart);
  const week: WeekCount = { meat: 0, fish: 0, legumes: 0 };
  for (const entry of input.entries) {
    if (entry.recipeId === undefined || entry.date < from || entry.date > to) continue;
    if (input.exceptId !== undefined && entry.id === input.exceptId) continue;
    const recipe = input.recipes.get(entry.recipeId);
    if (recipe === undefined) continue;
    const h = recipeHealth(recipe, input.foods, input.settings.health.minGrams);
    if (h.meat) week.meat += 1;
    if (h.fish) week.fish += 1;
    if (h.legumes) week.legumes += 1;
  }
  return week;
}

/** Reasons of the health rules for one recipe in a week; none when the rules are off. */
export function healthReasons(h: RecipeHealth, week: WeekCount, settings: Settings): Reason[] {
  const r = settings.health;
  if (!r.on) return [];
  const w = settings.planWeights;
  const reasons: Reason[] = [];
  if (h.meat && week.meat >= r.meatMax) {
    reasons.push({
      code: 'too-much-meat',
      points: -w.tooMuch,
      params: { n: week.meat, max: r.meatMax },
    });
  }
  if (h.fish && week.fish >= r.fishMax) {
    reasons.push({
      code: 'too-much-fish',
      points: -w.tooMuch,
      params: { n: week.fish, max: r.fishMax },
    });
  }
  if (h.fish && week.fish < r.fishMin) {
    reasons.push({
      code: 'fish-missing',
      points: w.missing,
      params: { n: week.fish, min: r.fishMin },
    });
  }
  if (h.legumes && week.legumes < r.legumesMin) {
    reasons.push({
      code: 'legumes-missing',
      points: w.missing,
      params: { n: week.legumes, min: r.legumesMin },
    });
  }
  if (h.main > 0) {
    const points = Math.round((w.vegShare * h.veg) / h.main);
    if (points > 0) reasons.push({ code: 'vegetables', points, params: { n: h.veg, m: h.main } });
  }
  if (h.wholegrain !== undefined && w.wholegrain > 0) {
    reasons.push({ code: 'wholegrain', points: w.wholegrain, params: { food: h.wholegrain } });
  }
  return reasons.filter((reason) => reason.points !== 0);
}

/** The line „Wochenbilanz“ of the week plan: counts and which limit is crossed. */
export function weekBalance(input: WeekInput): {
  count: WeekCount;
  meatOver: boolean;
  fishShort: boolean;
  fishOver: boolean;
  legumesShort: boolean;
} {
  const count = countWeek(input);
  const r = input.settings.health;
  return {
    count,
    meatOver: count.meat > r.meatMax,
    fishShort: count.fish < r.fishMin,
    fishOver: count.fish > r.fishMax,
    legumesShort: count.legumes < r.legumesMin,
  };
}

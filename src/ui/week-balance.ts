// The line „Wochenbilanz“ of the week plan as pieces, so that numbers over or under a limit stand out; from the copies on the device (M8, ADR-051).
import type { Food, PlanEntry, Person, Recipe, Settings } from '../domain/model/schema.ts';
import { weekNutrition } from '../domain/nutrition/week.ts';
import { weekBalance } from '../domain/planner/health.ts';
import { de, fill } from './i18n/de.ts';
import { formatNutrient } from './nutrition-format.ts';

export interface BalancePiece {
  text: string;
  warn: boolean;
}

/** `undefined` while the rules are off. */
export function balancePieces(input: {
  entries: readonly PlanEntry[];
  recipes: readonly Recipe[];
  foods: readonly Food[];
  settings: Settings;
  date: string;
}): BalancePiece[] | undefined {
  const { settings } = input;
  const r = settings.health;
  if (!r.on) return undefined;
  const balance = weekBalance({
    entries: input.entries,
    recipes: new Map(input.recipes.map((recipe) => [recipe.id, recipe])),
    foods: new Map(input.foods.map((food) => [food.id, food])),
    settings,
    date: input.date,
  });
  const { count } = balance;
  const values: Record<string, BalancePiece> = {
    meat: { text: String(count.meat), warn: balance.meatOver },
    meatMax: { text: String(r.meatMax), warn: false },
    fish: { text: String(count.fish), warn: balance.fishShort || balance.fishOver },
    fishRange: {
      text:
        r.fishMin === r.fishMax ? String(r.fishMin) : `${String(r.fishMin)}–${String(r.fishMax)}`,
      warn: false,
    },
    legumes: { text: String(count.legumes), warn: balance.legumesShort },
    legumesMin: { text: String(r.legumesMin), warn: false },
  };
  return de.plan.balance
    .split(/(\{\w+\})/)
    .filter((part) => part !== '')
    .map((part) => values[part.slice(1, -1)] ?? { text: part, warn: false });
}

/** The line „Je Person und Tag“ with the reference of the DGE; `undefined` while the rules are off or no planned dish has values (M14, ADR-061). */
export function nutritionLine(input: {
  entries: readonly PlanEntry[];
  recipes: readonly Recipe[];
  foods: readonly Food[];
  settings: Settings;
  people: readonly Person[];
  date: string;
}): string | undefined {
  if (!input.settings.health.on) return undefined;
  const week = weekNutrition({
    entries: input.entries,
    recipes: new Map(input.recipes.map((recipe) => [recipe.id, recipe])),
    foods: new Map(input.foods.map((food) => [food.id, food])),
    settings: input.settings,
    date: input.date,
    people: input.people,
  });
  if (week === undefined) return undefined;
  const { perPersonDay: n, reference: r } = week;
  const pct = (kcal: number): string =>
    formatNutrient(n.kcal > 0 ? (kcal / n.kcal) * 100 : 0, 'kcal');
  const grams = (value: number): string => formatNutrient(value, 'g');
  return fill(de.plan.nutrition, {
    kcal: formatNutrient(n.kcal, 'kcal'),
    refKcal: `${String(r.kcal)} kcal`,
    salt: grams(n.salt),
    refSalt: `${(Math.round(r.sodiumMg * 0.25) / 100).toFixed(1).replace('.', ',')} g`,
    fiber: grams(n.fiber),
    refFiber:
      r.fiberMinG === undefined ? '' : fill(de.plan.nutritionFiber, { n: String(r.fiberMinG) }),
    fatPct: pct(n.fat * 9),
    refFat: String(r.fatMaxPct),
    carbsPct: pct(n.carbs * 4),
    refCarbs: String(r.carbsMinPct),
    satPct: pct(n.satFat * 9),
    refSat: String(r.satFatMaxPct),
    protein: grams(n.protein),
    sugar: grams(n.sugar),
  });
}

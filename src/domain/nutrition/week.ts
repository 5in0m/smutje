// Nutrients of the planned week per person and day, with the reference of the household's people; no verdict (M14, ADR-061).
import type { Person } from '../model/schema.ts';
import { personFactor, scaleIngredients } from '../model/scale.ts';
import { weekOf } from '../planner/health.ts';
import type { WeekInput } from '../planner/health.ts';
import { NUTRIENT_KEYS, type NutrientsPer100g } from '../foods/nutrients/index.ts';
import { referenceFor, type Reference } from './dge.ts';
import { perPortion, recipeNutrition } from './recipe.ts';

export interface WeekNutrition {
  perPersonDay: NutrientsPer100g;
  reference: Reference;
  /** Days of the week with at least one planned dish. */
  days: number;
}

type NutritionEntry = WeekInput['entries'][number] & {
  persons?: number | undefined;
  multiple?: number | undefined;
};

const zero = (): NutrientsPer100g => ({
  kcal: 0,
  protein: 0,
  fat: 0,
  satFat: 0,
  carbs: 0,
  sugar: 0,
  fiber: 0,
  salt: 0,
});

/** The mean of the references of all people; without people the default person (25 to under 51 years, no sex, low activity). */
function meanReference(people: readonly Person[], today: string): Reference {
  const all = (people.length === 0 ? [{}] : people).map((person) => referenceFor(person, today));
  const mean = (pick: (r: Reference) => number): number =>
    all.reduce((sum, r) => sum + pick(r), 0) / all.length;
  const fibers = all
    .map((r) => r.fiberMinG)
    .filter((value): value is number => value !== undefined);
  return {
    kcal: Math.round(mean((r) => r.kcal)),
    sodiumMg: Math.round(mean((r) => r.sodiumMg)),
    ...(fibers.length === 0
      ? {}
      : { fiberMinG: Math.round(fibers.reduce((a, b) => a + b, 0) / fibers.length) }),
    fatMaxPct: Math.round(mean((r) => r.fatMaxPct)),
    carbsMinPct: Math.round(mean((r) => r.carbsMinPct)),
    satFatMaxPct: Math.round(mean((r) => r.satFatMaxPct)),
  };
}

/** Mean per person and day of the planned dishes of the week of `date`; `undefined` if no dish has values. Entries without recipe do not count. */
export function weekNutrition(
  input: Omit<WeekInput, 'entries'> & {
    entries: readonly NutritionEntry[];
    people: readonly Person[];
  },
): WeekNutrition | undefined {
  const { from, to } = weekOf(input.date, input.settings.weekStart);
  const sum = zero();
  const days = new Set<string>();
  for (const entry of input.entries) {
    if (entry.recipeId === undefined || entry.date < from || entry.date > to) continue;
    const recipe = input.recipes.get(entry.recipeId);
    if (recipe === undefined) continue;
    const persons = Math.max(1, entry.persons ?? 1);
    const factor =
      recipe.basis.kind === 'person'
        ? personFactor(persons, input.settings.scaling)
        : (entry.multiple ?? 1);
    const { total } = recipeNutrition(scaleIngredients(recipe.ingredients, factor), input.foods);
    if (NUTRIENT_KEYS.every((key) => total[key] === 0)) continue;
    const each = perPortion(total, persons);
    for (const key of NUTRIENT_KEYS) sum[key] += each[key];
    days.add(entry.date);
  }
  if (days.size === 0) return undefined;
  const perPersonDay = zero();
  for (const key of NUTRIENT_KEYS) perPersonDay[key] = sum[key] / days.size;
  return {
    perPersonDay,
    reference: meanReference(input.people, input.date),
    days: days.size,
  };
}

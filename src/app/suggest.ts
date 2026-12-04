// Suggestions for one place in the plan: gathers recipes, pantry, foods, people, ratings and plan, scores and ranks on the server (P9, ADR-018).
import type { SuggestResponse } from '../domain/contract/suggest.ts';
import type { Finding } from '../domain/model/result.ts';
import { personSchema, type Person } from '../domain/model/schema.ts';
import { addDays } from '../domain/model/week.ts';
import { countWeek, weekOf } from '../domain/planner/health.ts';
import { rankRecipes, seedOf } from '../domain/planner/rank.ts';
import { scoreRecipe } from '../domain/planner/score.ts';
import type { PlanMode } from '../domain/planner/types.ts';
import type { DocumentStore } from '../domain/ports.ts';
import type { CommandResult } from './command-result.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { listPlan } from './plan.ts';
import { occasionsNear } from './occasions.ts';
import { listProducts } from './products.ts';
import { listRatings } from './ratings.ts';
import { readAllRecipes } from './recipes.ts';
import { getSettings } from './settings.ts';

/** How far before today and after the day earlier meals of a recipe count. */
export const LOOKAROUND_DAYS = 60;

export interface SuggestInput {
  date: string;
  mealId: string;
  personIds?: readonly string[] | undefined;
  persons?: number | undefined;
  entryId?: string | undefined;
  mode: PlanMode;
  offset: number;
  limit: number;
  seed?: number | undefined;
}

export function allPeople(store: DocumentStore): Person[] {
  return store.list('person').flatMap((doc) => {
    const parsed = personSchema.safeParse(doc.data);
    return parsed.success ? [parsed.data] : [];
  });
}

/** Reads only; findings for an unknown meal or person. */
export function suggestForSlot(
  store: DocumentStore,
  input: SuggestInput,
  today: string,
): CommandResult<SuggestResponse> {
  const settings = getSettings(store);
  const everyone = allPeople(store);
  const findings: Finding[] = [];
  if (!settings.meals.some((meal) => meal.id === input.mealId)) {
    findings.push({ level: 'error', path: 'mealId', code: 'unknown-meal' });
  }
  (input.personIds ?? []).forEach((personId, index) => {
    if (!everyone.some((person) => person.id === personId)) {
      findings.push({ level: 'error', path: `personIds.${String(index)}`, code: 'unknown-person' });
    }
  });
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };

  const people =
    input.personIds === undefined
      ? everyone
      : everyone.filter((person) => input.personIds?.includes(person.id));
  const persons = input.persons ?? (people.length > 0 ? people.length : settings.householdPersons);
  const slot = {
    date: input.date,
    mealId: input.mealId,
    personIds: people.map((person) => person.id),
    persons,
  };
  const present = new Set(slot.personIds);
  const ratings = listRatings(store, { personIds: slot.personIds }).map((r) => r.rating);
  const pantry = listPantry(store).items.map((item) => item.item);
  const products = listProducts(store).products.map(({ product }) => product);
  const foods = new Map(listFoods(store).foods.map(({ food }) => [food.id, food]));
  const weekFrom = weekOf(input.date, settings.weekStart).from;
  const lookBack = addDays(today, -LOOKAROUND_DAYS);
  const range = {
    // The whole week of the place counts for the health rules (M8).
    from: weekFrom < lookBack ? weekFrom : lookBack,
    to: addDays(input.date, LOOKAROUND_DAYS),
  };
  const plan = listPlan(store, range).entries.filter(({ entry }) => entry.id !== input.entryId);
  const recipes = readAllRecipes(store).recipes.map((r) => r.recipe);
  const titles = new Map(recipes.map((recipe) => [recipe.id, recipe.title]));
  const week = countWeek({
    entries: plan.map(({ entry }) => entry),
    recipes: new Map(recipes.map((recipe) => [recipe.id, recipe])),
    foods,
    settings,
    date: input.date,
    exceptId: input.entryId,
  });

  const occasions = occasionsNear(store, settings)(input.date);
  const scores = recipes.map((recipe) =>
    scoreRecipe({
      recipe,
      slot,
      mode: input.mode,
      people,
      ratings: ratings.filter((r) => r.recipeId === recipe.id && present.has(r.personId)),
      pantry,
      products,
      foods,
      lastDates: plan.flatMap(({ entry }) => (entry.recipeId === recipe.id ? [entry.date] : [])),
      settings,
      today,
      week,
      occasions,
    }),
  );
  const ranked = rankRecipes(scores, input.mode, input.seed ?? seedOf(input.date, input.mealId));
  const page = ranked.slice(input.offset, input.offset + input.limit);
  return {
    ok: true,
    value: {
      suggestions: page.map((score) => ({
        recipeId: score.recipeId,
        title: titles.get(score.recipeId) ?? '',
        points: score.points,
        reasons: score.reasons,
        blocks: score.blocks.map((code) => ({ code, params: score.blockParams[code] ?? {} })),
      })),
      total: ranked.length,
    },
  };
}

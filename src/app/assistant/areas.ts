// Narrow views of foods, pantry, plan, shopping list and household for an external AI; names of persons, preferences per person, prices, products, stores, notes and household articles never go out (ADR-036, ADR-007, ADR-049).
import { recipeFoods, withoutHousehold } from '../../domain/foods/household.ts';
import { inSeason, isAvailable, monthOf } from '../../domain/foods/season.ts';
import {
  LIST_FOODS_DEFAULT_LIMIT,
  PLAN_DEFAULT_DAYS,
  PLAN_MAX_DAYS,
  type AssistantArea,
  type GetPlanInput,
  type ListFoodsInput,
} from '../../domain/assistant/tools.ts';
import { daysUntil, expiryState } from '../../domain/model/pantry.ts';
import { personSchema, type AllergenCode, type Person } from '../../domain/model/schema.ts';
import { lineState } from '../../domain/model/shopping.ts';
import { addDays } from '../../domain/model/week.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import { getFood, listFoods } from '../foods.ts';
import { listPantry } from '../pantry.ts';
import { listPlan } from '../plan.ts';
import { getRecipe } from '../recipes.ts';
import { getSettings } from '../settings.ts';
import { getCurrentList, listEvents } from '../shopping.ts';

export interface AssistantFood {
  id: string;
  name: string;
  aisle: string;
  diet: string;
  season: number[];
  available: number[];
  inSeason: boolean;
  isAvailable: boolean;
}

export interface AssistantPantryItem {
  id: string;
  name: string;
  foodId: string | null;
  amount: number | null;
  unit: string | null;
  location: string;
  bestBefore: string | null;
  daysLeft: number | null;
  expiring: boolean;
  leftoverPortions: number | null;
}

export interface AssistantPlanEntry {
  id: string;
  date: string;
  mealId: string;
  recipeId: string | null;
  title: string;
  persons: number;
  time: string | null;
  cooked: boolean;
  leftover: boolean;
  origin: 'manual' | 'auto';
}

export interface AssistantShoppingLine {
  name: string;
  amount: number | null;
  unit: string | null;
  aisle: string;
  status: string;
}

export interface AssistantMeal {
  id: string;
  name: string;
  planned: boolean;
  from: string | null;
  to: string | null;
  latest: string | null;
  cookMinutes: number[] | null;
}

export interface AssistantDiet {
  diets: { diet: string; count: number }[];
  avoid: { foodId: string; name: string; count: number }[];
  /** Avoided groups (P40, ADR-059): number of persons per group, no names, no exceptions. */
  groups: { group: AllergenCode; count: number }[];
}

export interface AssistantHousehold {
  today: string;
  month: number;
  persons: number;
  meals: AssistantMeal[];
  diet?: AssistantDiet;
}

const lower = (text: string): string => text.toLocaleLowerCase('de');
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Foods by name; `inSeason`/`isAvailable` on the given days, else on `today` (P11). */
export function listFoodsForAssistant(
  store: DocumentStore,
  input: ListFoodsInput,
  today: string,
): { foods: AssistantFood[] } {
  const query = input.query === undefined ? undefined : lower(input.query);
  const foods = recipeFoods(listFoods(store).foods.map((entry) => entry.food))
    .filter(
      (food) =>
        query === undefined ||
        lower(food.name).includes(query) ||
        food.synonyms.some((synonym) => lower(synonym).includes(query)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'de') || compareText(a.id, b.id))
    .slice(0, input.limit ?? LIST_FOODS_DEFAULT_LIMIT)
    .map((food) => ({
      id: food.id,
      name: food.name,
      aisle: food.aisle,
      diet: food.diet,
      season: food.season,
      available: food.available,
      inSeason: inSeason(food, input.inSeasonOn ?? today),
      isAvailable: isAvailable(food, input.availableOn ?? today),
    }));
  return { foods };
}

/** Every pantry item with expiry and leftovers; never product, photo, price, staple flag or household article (P29). */
export function pantryForAssistant(
  store: DocumentStore,
  today: string,
): { today: string; items: AssistantPantryItem[] } {
  const settings = getSettings(store);
  const locationName = new Map(settings.locations.map((location) => [location.id, location.name]));
  const all = listPantry(store).items.map(({ item }) => item);
  const foods = listFoods(store).foods.map(({ food }) => food);
  const items = withoutHousehold(all, foods).map((item) => {
    const state = expiryState(item.bestBefore, today, settings.soonDays);
    return {
      id: item.id,
      name: item.name,
      foodId: item.foodId ?? null,
      amount: item.amount ?? null,
      unit: item.unit ?? null,
      location: locationName.get(item.locationId) ?? item.locationId,
      bestBefore: item.bestBefore ?? null,
      daysLeft: item.bestBefore === undefined ? null : daysUntil(item.bestBefore, today),
      expiring: state === 'soon' || state === 'expired',
      leftoverPortions: item.leftover?.portions ?? null,
    };
  });
  return { today, items };
}

/** The plan from `from` to `to` (default today to today + 13), at most 42 days; never who eats. */
export function planForAssistant(
  store: DocumentStore,
  input: GetPlanInput,
  today: string,
): { from: string; to: string; entries: AssistantPlanEntry[] } | 'range' {
  const from = input.from ?? today;
  const to = input.to ?? addDays(from, PLAN_DEFAULT_DAYS - 1);
  const days = daysUntil(to, from) + 1;
  if (days < 1 || days > PLAN_MAX_DAYS) return 'range';
  const entries = listPlan(store, { from, to }).entries.map(({ entry }) => ({
    id: entry.id,
    date: entry.date,
    mealId: entry.mealId,
    recipeId: entry.recipeId ?? null,
    title:
      (entry.recipeId === undefined ? undefined : getRecipe(store, entry.recipeId)?.recipe.title) ??
      entry.text ??
      '',
    persons: entry.persons,
    time: entry.time ?? null,
    cooked: entry.cooked,
    leftover: entry.leftoverId !== undefined,
    origin: entry.origin ?? 'manual',
  }));
  return { from, to, entries };
}

const HOUSEHOLD_LINE_AISLES: ReadonlySet<string> = new Set(['drogerie', 'haushalt', 'garten']);

/**
 * The lines of the current list with their status; never products, packs, prices or household
 * articles (by food or aisle, P29). A line without food in `sonstiges` cannot be told apart and stays.
 */
export function shoppingForAssistant(store: DocumentStore): {
  from: string | null;
  to: string | null;
  lines: AssistantShoppingLine[];
} {
  const current = getCurrentList(store);
  if (current === undefined) return { from: null, to: null, lines: [] };
  const { list } = current;
  const events = listEvents(store, list.id).map(({ event }) => event);
  const foods = listFoods(store).foods.map(({ food }) => food);
  const kept = withoutHousehold(list.lines, foods).filter(
    (line) => !HOUSEHOLD_LINE_AISLES.has(line.aisle),
  );
  const lines = kept.map((line) => ({
    name: line.name,
    amount: line.amount ?? null,
    unit: line.unit ?? null,
    aisle: line.aisle,
    status: lineState(events.filter((event) => event.key === line.key)).status,
  }));
  return { from: list.from, to: list.to, lines };
}

function readPeople(store: DocumentStore): Person[] {
  return store.list('person').flatMap((doc) => {
    const parsed = personSchema.safeParse(doc.data);
    return parsed.success ? [parsed.data] : [];
  });
}

/** Diets and intolerances counted per value; never who it is, never dislikes or favorites. */
function dietOf(store: DocumentStore, people: readonly Person[]): AssistantDiet {
  const diets = new Map<string, number>();
  const avoid = new Map<string, number>();
  const groups = new Map<AllergenCode, number>();
  for (const person of people) {
    for (const g of new Set((person.avoidGroups ?? []).map((a) => a.group))) {
      groups.set(g, (groups.get(g) ?? 0) + 1);
    }
    if (person.diet !== 'all') diets.set(person.diet, (diets.get(person.diet) ?? 0) + 1);
    for (const foodId of new Set(person.intolerances)) {
      avoid.set(foodId, (avoid.get(foodId) ?? 0) + 1);
    }
  }
  return {
    diets: [...diets]
      .sort(([a], [b]) => compareText(a, b))
      .map(([diet, count]) => ({ diet, count })),
    avoid: [...avoid]
      .sort(([a], [b]) => compareText(a, b))
      .map(([foodId, count]) => ({
        foodId,
        name: getFood(store, foodId)?.food.name ?? foodId,
        count,
      })),
    groups: [...groups]
      .sort(([a], [b]) => compareText(a, b))
      .map(([group, count]) => ({ group, count })),
  };
}

/** Today, meals with times, number of persons and, when the area is on, diet without names. */
export function householdForAssistant(
  store: DocumentStore,
  today: string,
  areas: Readonly<Record<AssistantArea, boolean>>,
): AssistantHousehold {
  const settings = getSettings(store);
  const people = readPeople(store);
  const meals = settings.meals.map((meal) => ({
    id: meal.id,
    name: meal.name,
    planned: meal.planned,
    from: meal.from ?? null,
    to: meal.to ?? null,
    latest: meal.latest ?? null,
    cookMinutes: meal.cookMinutes ?? null,
  }));
  const household: AssistantHousehold = {
    today,
    month: monthOf(today),
    persons: people.length > 0 ? people.length : settings.householdPersons,
    meals,
  };
  return areas.diet ? { ...household, diet: dietOf(store, people) } : household;
}

// „Planen lassen“: fills chosen places with leftovers first and the best recipes, place by place; pure, today and seed are parameters (P9, ADR-019).
import type { NearOccasion } from '../calendar/occasions.ts';
import { entryDefaults } from '../model/meal-time.ts';
import { daysUntil } from '../model/pantry.ts';
import type { PlanChange, PlanProposal } from '../model/plan-proposal.ts';
import type {
  Food,
  PantryItem,
  Person,
  PlanEntry,
  Product,
  Rating,
  Recipe,
  Settings,
} from '../model/schema.ts';
import { countWeek } from './health.ts';
import { rankRecipes } from './rank.ts';
import { scoreRecipe } from './score.ts';
import type { Reason, Slot } from './types.ts';

export interface PlanSlotsInput {
  slots: readonly Slot[];
  recipes: readonly Recipe[];
  people: readonly Person[]; // everyone; each place takes those present
  ratings: readonly Rating[];
  pantry: readonly PantryItem[];
  products: readonly Product[];
  foods: ReadonlyMap<string, Food>;
  plan: readonly PlanEntry[]; // entries around the places, for the distance between meals
  settings: Settings;
  today: string;
  seed: number;
  /** Special days near a date (T4); missing = none. */
  occasionsOf?: (date: string) => readonly NearOccasion[];
}

export interface PlanSlotsResult {
  /** `undefined` when no place found anything. */
  proposal: PlanProposal | undefined;
  /** Places without a candidate (`no-match`); in the answer, not in the format. */
  dropped: { date: string; mealId: string }[];
}

type AddChange = Extract<PlanChange, { op: 'add' }>;
const MAX_REASONS = 10;
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** A leftover is ruled out by the same people rules as its recipe; the rest no longer matter once it is cooked. */
const LEFTOVER_BLOCKS = new Set(['intolerance', 'diet', 'veto']);

interface Candidate {
  points: number;
  change: Omit<AddChange, 'op' | 'date' | 'mealId'>;
  recipeId?: string;
  leftoverId?: string;
}

function orderSlots(slots: readonly Slot[], settings: Settings): Slot[] {
  const meals = settings.meals.map((meal) => meal.id);
  return [...slots].sort(
    (a, b) => compareText(a.date, b.date) || meals.indexOf(a.mealId) - meals.indexOf(b.mealId),
  );
}

export function planSlots(input: PlanSlotsInput): PlanSlotsResult {
  const { settings, foods } = input;
  const w = settings.planWeights;
  const recipesById = new Map(input.recipes.map((recipe) => [recipe.id, recipe]));
  const changes: AddChange[] = [];
  const dropped: PlanSlotsResult['dropped'] = [];
  const usedLeftovers = new Set<string>();
  const usedExpiring = new Set<string>();
  const chosenDates = new Map<string, string[]>();
  // Recipes this proposal already chose, for the health rules of their week (M8); leftovers do not count.
  const chosen: { date: string; recipeId: string }[] = [];

  orderSlots(input.slots, settings).forEach((slot, index) => {
    const present = input.people.filter((person) => slot.personIds.includes(person.id));
    const presentIds = new Set(present.map((person) => person.id));
    // A food chosen for an earlier place no longer counts as expiring soon (P9).
    const pantry = input.pantry.map((item) => {
      if (item.foodId === undefined || !usedExpiring.has(item.foodId)) return item;
      const copy: PantryItem = { ...item };
      delete copy.bestBefore;
      return copy;
    });
    const week = countWeek({
      entries: [...input.plan, ...chosen],
      recipes: recipesById,
      foods,
      settings,
      date: slot.date,
    });
    const score = (recipe: Recipe) =>
      scoreRecipe({
        recipe,
        slot,
        mode: 'auto',
        people: present,
        ratings: input.ratings.filter(
          (r) => r.recipeId === recipe.id && presentIds.has(r.personId),
        ),
        pantry,
        products: input.products,
        foods,
        lastDates: [
          ...input.plan.flatMap((entry) => (entry.recipeId === recipe.id ? [entry.date] : [])),
          ...(chosenDates.get(recipe.id) ?? []),
        ],
        settings,
        today: input.today,
        week,
        occasions: input.occasionsOf?.(slot.date) ?? [],
      });

    const candidates: Candidate[] = [];
    for (const item of input.pantry) {
      const { leftover, bestBefore } = item;
      if (leftover === undefined || usedLeftovers.has(item.id)) continue;
      if (bestBefore === undefined || bestBefore < slot.date || leftover.portions < 1) continue;
      const recipe = recipesById.get(leftover.recipeId);
      if (recipe !== undefined && score(recipe).blocks.some((b) => LEFTOVER_BLOCKS.has(b))) {
        continue;
      }
      const soon = daysUntil(bestBefore, slot.date) <= settings.soonDays ? 1 : 0;
      const points = w.leftover + Math.round(w.expiring * soon);
      const reasons: Reason[] = [{ code: 'leftover', points, params: { date: bestBefore } }];
      candidates.push({
        points,
        leftoverId: item.id,
        change: {
          text: (recipe === undefined ? item.name : `Rest von ${recipe.title}`).slice(0, 200),
          leftoverId: item.id,
          persons: Math.min(slot.persons, leftover.portions),
          reasons,
        },
      });
    }
    // Leftovers first: by points, then the one that keeps shortest, then id.
    candidates.sort(
      (a, b) =>
        b.points - a.points ||
        compareText(
          input.pantry.find((i) => i.id === a.leftoverId)?.bestBefore ?? '',
          input.pantry.find((i) => i.id === b.leftoverId)?.bestBefore ?? '',
        ) ||
        compareText(a.leftoverId ?? '', b.leftoverId ?? ''),
    );
    const [best] = rankRecipes(input.recipes.map(score), 'auto', (input.seed + index) >>> 0);
    if (best !== undefined) {
      candidates.push({
        points: best.points,
        recipeId: best.recipeId,
        change: {
          recipeId: best.recipeId,
          persons: slot.persons,
          reasons: best.reasons.slice(0, MAX_REASONS),
        },
      });
    }
    // On equal points the leftover wins (stable sort keeps it in front).
    const [pick] = [...candidates].sort((a, b) => b.points - a.points);
    if (pick === undefined) {
      dropped.push({ date: slot.date, mealId: slot.mealId });
      return;
    }
    if (pick.leftoverId !== undefined) usedLeftovers.add(pick.leftoverId);
    if (pick.recipeId !== undefined) {
      chosenDates.set(pick.recipeId, [...(chosenDates.get(pick.recipeId) ?? []), slot.date]);
      chosen.push({ date: slot.date, recipeId: pick.recipeId });
      const recipe = recipesById.get(pick.recipeId);
      for (const ingredient of recipe?.ingredients ?? []) {
        if (ingredient.foodId !== undefined) usedExpiring.add(ingredient.foodId);
      }
    }
    const meal = settings.meals.find((m) => m.id === slot.mealId);
    const time = meal === undefined ? undefined : entryDefaults(meal).time;
    const everyone = slot.personIds.length === input.people.length;
    changes.push({
      op: 'add',
      date: slot.date,
      mealId: slot.mealId,
      ...pick.change,
      ...(everyone || slot.personIds.length === 0 ? {} : { personIds: [...slot.personIds] }),
      ...(time === undefined ? {} : { time }),
    });
  });

  return {
    proposal:
      changes.length === 0
        ? undefined
        : { format: 'smutje.plan-proposal', version: 1, source: 'planner', changes },
    dropped,
  };
}

// „Umplanen“: up to three variants for one entry (move, chain, drop) with their cost in replan weights; pure, today and seed are parameters (P9, ADR-019).
import type { PlanChange, PlanProposal } from '../model/plan-proposal.ts';
import type { Food, PantryItem, PlanEntry, Recipe, Settings } from '../model/schema.ts';
import { toCook } from '../model/prepared.ts';
import { addDays } from '../model/week.ts';
import { createRandom } from '../random.ts';
import { freeSlots } from './free-slots.ts';
import type { Reason } from './types.ts';

export const HORIZON_DAYS = 13;
export const MAX_VARIANTS = 3;

export type ReplanKind = 'move' | 'chain' | 'drop';
export type Replacement = { recipeId: string } | { text: string } | null;

export interface ReplanInput {
  target: PlanEntry;
  replacement: Replacement;
  plan: readonly PlanEntry[];
  recipes: readonly Recipe[];
  pantry: readonly PantryItem[];
  foods: ReadonlyMap<string, Food>;
  settings: Settings;
  today: string;
  seed: number;
}

export interface ReplanVariant {
  kind: ReplanKind;
  proposal: PlanProposal;
  cost: number;
}

type Place = { date: string; mealId: string };
type AddChange = Extract<PlanChange, { op: 'add' }>;
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Smutje may move it: planned by Smutje, from today on, not cooked (P9). */
const isMovable = (entry: PlanEntry, today: string): boolean =>
  (entry.origin ?? 'manual') === 'auto' && entry.date >= today && toCook(entry);

export function replan(input: ReplanInput): { variants: ReplanVariant[] } {
  const { target, settings, today } = input;
  const w = settings.planWeights;
  const meals = settings.meals.map((meal) => meal.id);
  const position = (place: Place): string =>
    `${place.date}/${String(meals.indexOf(place.mealId)).padStart(3, '0')}`;
  const after = (a: Place, b: Place): boolean => position(a) > position(b);
  const recipes = new Map(input.recipes.map((recipe) => [recipe.id, recipe]));
  const titleOf = (entry: PlanEntry): string =>
    (entry.recipeId === undefined ? undefined : recipes.get(entry.recipeId)?.title) ??
    entry.text ??
    '';

  const last = addDays(target.date, HORIZON_DAYS);
  const from = target.date > today ? target.date : today;
  const horizon = input.plan
    .filter((e) => e.id !== target.id && e.date >= from && e.date <= last && toCook(e))
    .sort((a, b) => compareText(position(a), position(b)) || compareText(a.id, b.id));
  const free = freeSlots(input.plan, settings, addDays(target.date, 1), last);
  const freeAfter = (place: Place): Place | undefined => free.find((s) => after(s, place));

  /** The first ingredient in the pantry that expires between the old day and the new one. */
  const expiresBefore = (entry: PlanEntry, to: string): Reason | undefined => {
    const recipe = entry.recipeId === undefined ? undefined : recipes.get(entry.recipeId);
    const foodIds = new Set(recipe?.ingredients.flatMap((i) => (i.foodId ? [i.foodId] : [])));
    const [hit] = input.pantry
      .flatMap((item) =>
        item.foodId !== undefined &&
        foodIds.has(item.foodId) &&
        item.bestBefore !== undefined &&
        entry.date <= item.bestBefore &&
        item.bestBefore < to
          ? [{ foodId: item.foodId, date: item.bestBefore }]
          : [],
      )
      .sort((a, b) => compareText(a.date, b.date) || compareText(a.foodId, b.foodId));
    if (hit === undefined) return undefined;
    const food = input.foods.get(hit.foodId)?.name ?? hit.foodId;
    return { code: 'expiring', points: -w.replanExpires, params: { food, date: hit.date } };
  };

  const move = (entry: PlanEntry, to: Place): { change: PlanChange; cost: number } => {
    const expiring = expiresBefore(entry, to.date);
    const reasons: Reason[] = [
      {
        code: 'moved',
        points: -w.replanMove,
        params: { title: titleOf(entry), day: to.date },
      },
      ...(expiring === undefined ? [] : [expiring]),
    ];
    return {
      change: { op: 'move', entryId: entry.id, ...to, reasons },
      cost: w.replanMove + (expiring === undefined ? 0 : w.replanExpires),
    };
  };
  const drop = (entry: PlanEntry): { change: PlanChange; cost: number } => ({
    change: {
      op: 'remove',
      entryId: entry.id,
      reasons: [{ code: 'dropped', points: -w.replanDrop, params: { title: titleOf(entry) } }],
    },
    cost: w.replanDrop,
  });

  const found: { kind: ReplanKind; steps: { change: PlanChange; cost: number }[] }[] = [];
  if (target.recipeId !== undefined) {
    const first = freeAfter(target);
    if (first !== undefined) found.push({ kind: 'move', steps: [move(target, first)] });
    const next = horizon.find((entry) => after(entry, target) && isMovable(entry, today));
    if (next !== undefined) {
      const room = freeAfter(next);
      found.push({
        kind: 'chain',
        steps: [move(target, next), room === undefined ? drop(next) : move(next, room)],
      });
    }
  }
  found.push({ kind: 'drop', steps: [drop(target)] });

  const extra = replacementOf(input.replacement, target, titleOf(target));
  const random = createRandom(input.seed);
  const seen = new Set<string>();
  const variants = found
    .map((variant) => ({ ...variant, tie: random() }))
    .sort(
      (a, b) =>
        a.steps.reduce((sum, s) => sum + s.cost, 0) - b.steps.reduce((sum, s) => sum + s.cost, 0) ||
        a.tie - b.tie,
    )
    .flatMap(({ kind, steps }): ReplanVariant[] => {
      const changes = [...(extra === undefined ? [] : [extra]), ...steps.map((s) => s.change)];
      const key = JSON.stringify(changes);
      if (seen.has(key)) return [];
      seen.add(key);
      return [
        {
          kind,
          cost: steps.reduce((sum, s) => sum + s.cost, 0),
          proposal: { format: 'smutje.plan-proposal', version: 1, source: 'planner', changes },
        },
      ];
    })
    .slice(0, MAX_VARIANTS);

  return { variants };
}

/** The `add` on the place of `target` for the chosen replacement; `apply` makes it `manual` (reason `replacement`). */
function replacementOf(
  replacement: Replacement,
  target: PlanEntry,
  title: string,
): AddChange | undefined {
  if (replacement === null) return undefined;
  return {
    op: 'add',
    date: target.date,
    mealId: target.mealId,
    ...('recipeId' in replacement
      ? { recipeId: replacement.recipeId }
      : { text: replacement.text.trim().slice(0, 200) }),
    persons: target.persons,
    ...(target.personIds === undefined ? {} : { personIds: [...target.personIds] }),
    ...(target.time === undefined ? {} : { time: target.time }),
    reasons: [{ code: 'replacement', points: 0, params: { title } }],
  };
}

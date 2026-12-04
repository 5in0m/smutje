// „Frag Smutje“: scores the recipes for the chosen places without AI, sends only candidates and names to the AI, stores its answer as a proposal from outside (M6, ADR-039, ADR-019).
import { recipeFoods, withoutHousehold } from '../domain/foods/household.ts';
import { planWishInput } from '../domain/ai/plan-input.ts';
import { planFromWishTask, toPlanProposal } from '../domain/ai/plan-tasks.ts';
import type { PlanAskRequest, PlanAskResponse } from '../domain/contract/plan-ask.ts';
import type { PlanChange } from '../domain/model/plan-proposal.ts';
import type { Finding } from '../domain/model/result.ts';
import { addDays } from '../domain/model/week.ts';
import { rankRecipes, seedOf } from '../domain/planner/rank.ts';
import { countWeek } from '../domain/planner/health.ts';
import { scoreRecipe } from '../domain/planner/score.ts';
import { runAiTask, type AiDeps } from './ai.ts';
import type { CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { listPlan } from './plan.ts';
import { listProducts } from './products.ts';
import { saveProposal } from './proposals.ts';
import { listRatings } from './ratings.ts';
import { readAllRecipes } from './recipes.ts';
import { getSettings } from './settings.ts';
import { allPeople, LOOKAROUND_DAYS } from './suggest.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Asks the AI once. Places that are taken or past are left out; none left is `no-slots`.
 * `aiPlanning: false` is the finding `ai-planning-off`, before anything is read or sent.
 */
export async function askPlanner(
  deps: AiDeps,
  ctx: CommandContext,
  input: PlanAskRequest,
  today: string,
): Promise<CommandResult<PlanAskResponse>> {
  const { store } = deps;
  const settings = getSettings(store);
  if (!settings.aiPlanning) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'aiPlanning', code: 'ai-planning-off' }],
    };
  }
  const everyone = allPeople(store);
  const findings: Finding[] = [];
  input.slots.forEach((place, index) => {
    if (!settings.meals.some((meal) => meal.id === place.mealId)) {
      findings.push({
        level: 'error',
        path: `slots.${String(index)}.mealId`,
        code: 'unknown-meal',
      });
    }
  });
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
  const persons = people.length > 0 ? people.length : settings.householdPersons;
  const last =
    input.slots
      .map((s) => s.date)
      .sort(compareText)
      .at(-1) ?? today;
  const plan = listPlan(store, {
    from: addDays(today, -LOOKAROUND_DAYS),
    to: addDays(last, LOOKAROUND_DAYS),
  }).entries.map(({ entry }) => entry);
  const taken = new Set(plan.map((entry) => `${entry.date}/${entry.mealId}`));
  const places = [...new Map(input.slots.map((s) => [`${s.date}/${s.mealId}`, s])).values()].filter(
    (s) => s.date >= today && !taken.has(`${s.date}/${s.mealId}`),
  );
  if (places.length === 0) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'slots', code: 'no-slots' }],
    };
  }

  const personIds = people.map((person) => person.id);
  const present = new Set(personIds);
  const recipes = readAllRecipes(store).recipes.map(({ recipe }) => recipe);
  const ratings = listRatings(store, { personIds }).map(({ rating }) => rating);
  // Household articles never go to an AI (P29): no pantry items of them, no foods.
  const allFoods = listFoods(store).foods.map(({ food }) => food);
  const pantry = withoutHousehold(
    listPantry(store).items.map(({ item }) => item),
    allFoods,
  );
  const products = listProducts(store).products.map(({ product }) => product);
  const foodList = recipeFoods(allFoods);
  const foods = new Map(foodList.map((food) => [food.id, food]));
  // The preselection counts with the week of the first place; nothing of it goes to the AI (M8, ADR-039).
  const week = countWeek({
    entries: plan,
    recipes: new Map(recipes.map((recipe) => [recipe.id, recipe])),
    foods,
    settings,
    date: places.map((s) => s.date).sort(compareText)[0] ?? today,
  });
  const perSlot = places.map((place) => {
    const slot = { ...place, personIds, persons };
    const scores = recipes.map((recipe) =>
      scoreRecipe({
        recipe,
        slot,
        mode: 'auto',
        people,
        ratings: ratings.filter((r) => r.recipeId === recipe.id && present.has(r.personId)),
        pantry,
        products,
        foods,
        lastDates: plan.flatMap(({ recipeId, date }) => (recipeId === recipe.id ? [date] : [])),
        settings,
        today,
        week,
      }),
    );
    // Blocked recipes stay in the list, so that pickCandidates sees them at every place.
    const ranked = rankRecipes(scores, 'auto', seedOf(place.date, place.mealId));
    const kept = new Set(ranked.map((score) => score.recipeId));
    return [...ranked, ...scores.filter((score) => !kept.has(score.recipeId))];
  });

  const wishInput = planWishInput({
    wish: input.wish,
    today,
    slots: places,
    meals: settings.meals,
    recipes,
    perSlot,
    pantry,
    foods: foodList,
    soonDays: settings.soonDays,
  });
  const outcome = await runAiTask(deps, planFromWishTask(wishInput));
  if (!outcome.ok) return { ok: true, value: { ok: false, reason: outcome.reason } };

  const { proposal, dropped, comment } = toPlanProposal(outcome.value, {
    candidates: new Set(wishInput.candidates.map((candidate) => candidate.id)),
    slots: new Set(places.map((s) => `${s.date}/${s.mealId}`)),
  });
  const none = { ok: true as const, comment: comment ?? null, dropped };
  if (proposal === null) return { ok: true, value: { ...none, id: null, version: null, proposal } };

  const everyoneThere = input.personIds === undefined || personIds.length === everyone.length;
  const changes = proposal.changes.map((change): PlanChange =>
    change.op === 'add' && !everyoneThere ? { ...change, personIds: [...personIds] } : change,
  );
  const stored = { ...proposal, changes };
  const saved = saveProposal(store, ctx, stored, {});
  if (!saved.ok) return saved;
  return { ok: true, value: { ...none, ...saved.value, proposal: stored } };
}

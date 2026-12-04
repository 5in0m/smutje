// „Mit eigenem Chat planen“: the text for a chat built from the same narrow views as the MCP tools (areas respected), and the pasted answer stored as a proposal from outside (Z4, ADR-037, ADR-036).
import { recipeFoods, withoutHousehold } from '../../domain/foods/household.ts';
import { PASTE_MAX_CHARS, extractProposalJson } from '../../domain/assistant/paste.ts';
import { assistantAreas } from '../../domain/assistant/areas.ts';
import { buildChatText, type ChatTextInput } from '../../domain/assistant/chat-text.ts';
import type { ChatContextRequest, ChatContextResponse } from '../../domain/contract/assistant.ts';
import { seasonalFoods } from '../../domain/foods/season.ts';
import { MAX_SEASON_NAMES, pickCandidates } from '../../domain/ai/plan-input.ts';
import { recipeMinutes } from '../../domain/model/meal-time.ts';
import type { Finding } from '../../domain/model/result.ts';
import { addDays } from '../../domain/model/week.ts';
import { rankRecipes, seedOf } from '../../domain/planner/rank.ts';
import { scoreRecipe } from '../../domain/planner/score.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { CommandContext } from '../context.ts';
import { listFoods } from '../foods.ts';
import { listPantry } from '../pantry.ts';
import { listPlan } from '../plan.ts';
import { listProducts } from '../products.ts';
import { listRatings } from '../ratings.ts';
import { readAllRecipes } from '../recipes.ts';
import { getSettings } from '../settings.ts';
import { allPeople, LOOKAROUND_DAYS } from '../suggest.ts';
import {
  householdForAssistant,
  pantryForAssistant,
  planForAssistant,
  shoppingForAssistant,
} from './areas.ts';
import { submitExternalProposal, type Dropped } from './propose.ts';

/** Recipes in the text at most; the best ones by points, none that is blocked (Z4). */
export const MAX_CHAT_CANDIDATES = 150;

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export type ChatContextResult =
  { ok: true; value: ChatContextResponse } | { ok: false; findings: Finding[] };

/**
 * The text for the chat. Places that are taken or past are left out; none left is `no-slots`.
 * Pantry, plan, shopping list and diet only with their area on (ADR-036); never names or prices.
 */
export function chatContext(
  store: DocumentStore,
  input: ChatContextRequest,
  today: string,
  maxCandidates = MAX_CHAT_CANDIDATES,
): ChatContextResult {
  const settings = getSettings(store);
  const areas = assistantAreas(settings);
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
  if (findings.length > 0) return { ok: false, findings };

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
    return { ok: false, findings: [{ level: 'error', path: 'slots', code: 'no-slots' }] };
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
      }),
    );
    const ranked = rankRecipes(scores, 'auto', seedOf(place.date, place.mealId));
    const kept = new Set(ranked.map((score) => score.recipeId));
    return [...ranked, ...scores.filter((score) => !kept.has(score.recipeId))];
  });
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const candidates = pickCandidates(perSlot, maxCandidates).flatMap((id) => {
    const recipe = byId.get(id);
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
  });

  const household = householdForAssistant(store, today, areas);
  const text: ChatTextInput = {
    today,
    slots: places.map(({ date, mealId }) => ({
      date,
      mealId,
      mealName: settings.meals.find((meal) => meal.id === mealId)?.name ?? mealId,
    })),
    household: {
      persons,
      ...(household.diet === undefined
        ? {}
        : {
            diet: {
              diets: household.diet.diets,
              avoid: household.diet.avoid.map(({ name, count }) => ({ name, count })),
            },
          }),
    },
    inSeason: seasonalFoods(foodList, today)
      .slice(0, MAX_SEASON_NAMES)
      .map((food) => food.name),
    candidates,
  };
  if (areas.pantry) {
    text.pantry = pantryForAssistant(store, today).items.map((item) => ({
      name: item.name,
      amount: item.amount,
      unit: item.unit,
      bestBefore: item.bestBefore,
      expiring: item.expiring,
      leftoverPortions: item.leftoverPortions,
    }));
  }
  if (areas.plan) {
    const view = planForAssistant(store, {}, today);
    text.plan =
      view === 'range'
        ? []
        : view.entries.map((e) => ({ date: e.date, mealId: e.mealId, title: e.title }));
  }
  if (areas.shopping) {
    text.shopping = shoppingForAssistant(store)
      .lines.filter((line) => line.status !== 'bought')
      .map(({ name, amount, unit }) => ({ name, amount, unit }));
  }
  return { ok: true, value: buildChatText(text) };
}

export type PasteResult =
  | { ok: true; id: string; accepted: number; dropped: Dropped }
  | { ok: false; code: 'too-large' | 'no-json' | 'bad-json' | 'too-many-proposals' }
  | { ok: false; code: 'invalid'; paths: string[] }
  | { ok: false; code: 'nothing-left'; dropped: Dropped };

/** The answer pasted from a chat, stored like one from MCP with `from.channel: 'paste'`; nothing is applied. */
export function pasteProposal(
  store: DocumentStore,
  ctx: CommandContext,
  text: string,
  today: string,
): PasteResult {
  const read = extractProposalJson(text.slice(0, PASTE_MAX_CHARS + 1));
  if (!read.ok) return read;
  const result = submitExternalProposal(
    store,
    ctx,
    { proposal: read.value, from: { channel: 'paste' } },
    today,
  );
  if (result.ok) return result;
  // A version clash with a fresh id only happens when ids repeat: a fault of the server.
  if (result.code === 'conflict') throw new Error('proposal-conflict');
  return result;
}

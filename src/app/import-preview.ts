// Preview of an import: read the source, match foods (learned → rule → AI), compare with the stored recipes; writes nothing (ARCHITECTURE.md §7, §9, ADR-031).
import { matchFoodsTask, MAX_MATCH_CALLS, MAX_MATCH_NAMES } from '../domain/ai/recipe-tasks.ts';
import type { AiFailure, AiOutcome, AiTask } from '../domain/ai/task.ts';
import { recipeFoods } from '../domain/foods/household.ts';
import { buildFoodIndex, matchFoodWithSource, type FoodIndex } from '../domain/foods/match.ts';
import { normalizeName } from '../domain/foods/normalize.ts';
import { diffRecipe, type RecipeFieldDiff } from '../domain/model/recipe-diff.ts';
import type { Finding } from '../domain/model/result.ts';
import type { Recipe, RecipeDraft } from '../domain/model/schema.ts';
import type { AiClient, AiUsageStore, DocumentStore, PageFetcher } from '../domain/ports.ts';
import { runAiTask } from './ai.ts';
import { getAiStatus } from './ai-config.ts';
import type { CommandResult } from './command-result.ts';
import { listFoods } from './foods.ts';
import { getSettings } from './settings.ts';
import { MAX_IMPORT_RECIPES } from './import-recipes.ts';
import { readSource, type ImportSource, type ReadDraft } from './import-read.ts';
import { readAllRecipes } from './recipes.ts';

export type { ImportSource };

export type FoodVia = 'source' | 'learned' | 'rule' | 'ai';

export interface FoodMatch {
  path: string;
  name: string;
  foodId: string | null;
  via: FoodVia | null;
}

export interface PreviewItem {
  draft: RecipeDraft;
  status: 'new' | 'same' | 'changed';
  existing?: { id: string; version: number; status: 'review' | 'approved' };
  diff: RecipeFieldDiff[];
  matches: FoodMatch[];
}

export interface ImportPreview {
  items: PreviewItem[];
  findings: Finding[];
  /** `used`: at least one answer of the AI came back; `failed`: the last failure. */
  ai: { used: boolean; failed?: AiFailure; costMicroUsd: number };
}

export interface PreviewDeps {
  store: DocumentStore;
  usage: AiUsageStore;
  client: AiClient;
  pages: PageFetcher;
  /** ISO timestamp. */
  now: string;
}

interface Matched {
  draft: RecipeDraft;
  matches: FoodMatch[];
}

/** Source ids the database knows, then learned spellings and rules, then the suggestion of a recipe answer. */
function matchDraft(
  read: ReadDraft,
  index: FoodIndex,
  known: ReadonlySet<string>,
  ignored: ReadonlySet<string>,
): Matched {
  const matches: FoodMatch[] = [];
  const ingredients = read.draft.ingredients.map((ingredient, i) => {
    const { foodId: given, ...rest } = ingredient;
    const path = `ingredients.${String(i)}`;
    let found: { foodId: string; via: FoodVia } | undefined;
    if (!read.fromAi && given !== undefined && known.has(given))
      found = { foodId: given, via: 'source' };
    const skipped = found === undefined && ignored.has(normalizeName(ingredient.name));
    found ??= matchFoodWithSource(ingredient.name, index, ignored);
    if (!skipped && found === undefined && read.fromAi && given !== undefined && known.has(given)) {
      found = { foodId: given, via: 'ai' };
    }
    matches.push({
      path,
      name: ingredient.name,
      foodId: found?.foodId ?? null,
      via: found?.via ?? null,
    });
    return found === undefined ? rest : { ...rest, foodId: found.foodId };
  });
  return { draft: { ...read.draft, ingredients }, matches };
}

/** Asks the AI for the names still open in drafts that did not come from the AI. */
async function matchOpenNames(
  items: readonly Matched[],
  fromAi: readonly boolean[],
  ask: <T>(task: AiTask<T>) => Promise<AiOutcome<T>>,
  foods: readonly { id: string; name: string }[],
  known: ReadonlySet<string>,
  ignored: ReadonlySet<string>,
): Promise<void> {
  const open = new Map<string, string>();
  items.forEach((item, i) => {
    if (fromAi[i] === true) return;
    for (const match of item.matches) {
      const key = normalizeName(match.name);
      if (match.foodId === null && key !== '' && !ignored.has(key) && !open.has(key))
        open.set(key, match.name);
    }
  });
  const names = [...open.values()].slice(0, MAX_MATCH_NAMES * MAX_MATCH_CALLS);
  const answers = new Map<string, string>();
  for (let start = 0; start < names.length; start += MAX_MATCH_NAMES) {
    const outcome = await ask(matchFoodsTask(names.slice(start, start + MAX_MATCH_NAMES), foods));
    if (!outcome.ok) break;
    for (const { name, food } of outcome.value.matches) {
      if (food !== null && known.has(food)) answers.set(normalizeName(name), food);
    }
  }
  items.forEach((item, i) => {
    if (fromAi[i] === true) return;
    for (const match of item.matches) {
      const key = normalizeName(match.name);
      const food = match.foodId === null && !ignored.has(key) ? answers.get(key) : undefined;
      if (food === undefined) continue;
      match.foodId = food;
      match.via = 'ai';
      const index = Number(match.path.split('.')[1]);
      const ingredient = item.draft.ingredients[index];
      if (ingredient !== undefined) item.draft.ingredients[index] = { ...ingredient, foodId: food };
    }
  });
}

function compare(items: readonly Matched[], store: DocumentStore): PreviewItem[] {
  const byKey = new Map<string, { recipe: Recipe; version: number }>();
  for (const entry of readAllRecipes(store).recipes) {
    const key = entry.recipe.source.key;
    if (key !== undefined && !byKey.has(key)) byKey.set(key, entry);
  }
  const seen = new Set<string>();
  return items.map(({ draft, matches }) => {
    const key = draft.source.key;
    let shown = draft;
    if (key !== undefined && seen.has(key)) {
      shown = {
        ...draft,
        reviewNotes: [
          ...draft.reviewNotes,
          { path: 'source.key', code: 'duplicate' as const },
        ].slice(0, 50),
      };
    }
    if (key !== undefined) seen.add(key);
    const stored = key === undefined ? undefined : byKey.get(key);
    if (stored === undefined) return { draft: shown, status: 'new', diff: [], matches };
    const diff = diffRecipe(stored.recipe, shown);
    return {
      draft: shown,
      status: diff.length === 0 ? 'same' : 'changed',
      existing: { id: stored.recipe.id, version: stored.version, status: stored.recipe.status },
      diff,
      matches,
    };
  });
}

export async function previewImport(
  deps: PreviewDeps,
  source: ImportSource,
): Promise<CommandResult<ImportPreview>> {
  // Household articles never go into recipes, nor to the AI as choices (P29).
  const foods = recipeFoods(listFoods(deps.store).foods.map((entry) => entry.food));
  const choices = foods.map((food) => ({ id: food.id, name: food.name }));
  const known = new Set(foods.map((food) => food.id));
  const ai: ImportPreview['ai'] = { used: false, costMicroUsd: 0 };
  const ask = async <T>(task: AiTask<T>): Promise<AiOutcome<T>> => {
    const outcome = await runAiTask(deps, task);
    ai.costMicroUsd += outcome.costMicroUsd;
    if (outcome.ok) ai.used = true;
    else ai.failed = outcome.reason;
    return outcome;
  };

  const occasionTags = [
    ...new Set(getSettings(deps.store).occasionTypes.flatMap((type) => type.tags)),
  ];
  const read = await readSource(source, {
    pages: deps.pages,
    foods: choices,
    occasionTags,
    ask,
  });
  if (read.drafts.length > MAX_IMPORT_RECIPES) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'recipes', code: 'too-many' }],
    };
  }
  const index = buildFoodIndex(foods);
  const ignored = new Set(getSettings(deps.store).ignoredTerms ?? []);
  const matched = read.drafts.map((entry) => matchDraft(entry, index, known, ignored));
  const fromAi = read.drafts.map((entry) => entry.fromAi);
  const aiOff = ['off', 'no-key', 'no-model'].includes(
    getAiStatus(deps.store, deps.usage, deps.now).reason ?? '',
  );
  if (!aiOff) await matchOpenNames(matched, fromAi, ask, choices, known, ignored);
  return { ok: true, value: { items: compare(matched, deps.store), findings: read.findings, ai } };
}

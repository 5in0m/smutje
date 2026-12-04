// „Umplanen“ on the server: gathers plan, recipes, pantry and foods around one entry and returns up to three variants; reads only (P9, ADR-019).
import type { ReplanRequest, ReplanResponse } from '../domain/contract/replan.ts';
import type { Finding } from '../domain/model/result.ts';
import { toCook } from '../domain/model/prepared.ts';
import type { PlanEntry } from '../domain/model/schema.ts';
import { addDays } from '../domain/model/week.ts';
import { seedOf } from '../domain/planner/rank.ts';
import { HORIZON_DAYS, replan } from '../domain/planner/replan.ts';
import type { DocumentStore } from '../domain/ports.ts';
import type { CommandResult } from './command-result.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { listPlan } from './plan.ts';
import { readAllRecipes } from './recipes.ts';
import { getSettings } from './settings.ts';

const finding = (code: string): CommandResult<never> => ({
  ok: false,
  reason: 'invalid',
  findings: [{ level: 'error', path: 'entryId', code } satisfies Finding],
});

export function replanEntry(
  store: DocumentStore,
  entryId: string,
  input: ReplanRequest,
  today: string,
): CommandResult<ReplanResponse> {
  const all = listPlan(store, { from: '0000-01-01' }).entries;
  const target = all.find(({ entry }) => entry.id === entryId)?.entry;
  if (target === undefined) return finding('unknown-entry');
  if (!toCook(target)) return finding('cooked');
  if (target.date < today) return finding('past');
  const recipes = readAllRecipes(store).recipes.map(({ recipe }) => recipe);
  const replacement = input.replacement;
  if (
    replacement !== null &&
    'recipeId' in replacement &&
    !recipes.some((r) => r.id === replacement.recipeId)
  ) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'replacement.recipeId', code: 'unknown-recipe' }],
    };
  }

  const last = addDays(target.date, HORIZON_DAYS);
  const near = all.filter(({ entry }) => entry.date >= today && entry.date <= last);
  const { variants } = replan({
    target,
    replacement,
    plan: near.map(({ entry }) => entry),
    recipes,
    pantry: listPantry(store).items.map(({ item }) => item),
    foods: new Map(listFoods(store).foods.map(({ food }) => [food.id, food])),
    settings: getSettings(store),
    today,
    seed: input.seed ?? seedOf(target.date, target.mealId),
  });

  const versions = new Map(near.map(({ entry, version }) => [entry.id, version]));
  const entries = new Map(near.map(({ entry }) => [entry.id, entry]));
  const before: Record<string, PlanEntry> = {};
  const named = new Set<string>();
  const result = variants.map(({ kind, proposal, cost }) => {
    const entryVersions: Record<string, number> = {};
    for (const change of proposal.changes) {
      if (change.op === 'add') {
        if (change.recipeId !== undefined) named.add(change.recipeId);
        continue;
      }
      const entry = entries.get(change.entryId);
      if (entry === undefined) continue;
      entryVersions[entry.id] = versions.get(entry.id) ?? 1;
      before[entry.id] = entry;
      if (entry.recipeId !== undefined) named.add(entry.recipeId);
    }
    return { kind, proposal, entryVersions, cost };
  });
  if (target.recipeId !== undefined) named.add(target.recipeId);
  const titles = Object.fromEntries(
    recipes.flatMap((recipe) => (named.has(recipe.id) ? [[recipe.id, recipe.title]] : [])),
  );
  return { ok: true, value: { variants: result, before, titles } };
}

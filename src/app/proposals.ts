// Plan proposals on the server: „Planen lassen“ stores a proposal, list, preview with today's state, discard; applying is in proposal-apply.ts (P9, ADR-019).
import type { z } from 'zod';
import type {
  createProposalRequest,
  CreateProposalResponse,
  PreviewProposalResponse,
  ProposalSummary,
} from '../domain/contract/proposals.ts';
import {
  PROPOSAL_KEEP_DAYS,
  planProposalDocSchema,
  type PlanProposal,
  type PlanProposalDoc,
  type ProposalFrom,
} from '../domain/model/plan-proposal.ts';
import type { Finding } from '../domain/model/result.ts';
import type { PlanEntry } from '../domain/model/schema.ts';
import { addDays } from '../domain/model/week.ts';
import { checkProposal, type CheckContext } from '../domain/planner/check.ts';
import { planSlots } from '../domain/planner/plan-slots.ts';
import { seedOf } from '../domain/planner/rank.ts';
import type { Slot } from '../domain/planner/types.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { listPlan } from './plan.ts';
import { listProducts } from './products.ts';
import { listRatings } from './ratings.ts';
import { readAllRecipes } from './recipes.ts';
import { occasionsNear } from './occasions.ts';
import { getSettings } from './settings.ts';
import { allPeople, LOOKAROUND_DAYS } from './suggest.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

type CreateInput = z.infer<typeof createProposalRequest>;

/** A stored proposal with its version, or `undefined` when it is missing or unreadable. */
export function getProposal(
  store: DocumentStore,
  id: string,
): { doc: PlanProposalDoc; version: number } | undefined {
  const stored = store.get('plan-proposal', id);
  const parsed = planProposalDocSchema.safeParse(stored?.data);
  return stored !== undefined && parsed.success
    ? { doc: parsed.data, version: stored.version }
    : undefined;
}

/** Everything `checkProposal` needs from the store, for today. */
export function checkContext(store: DocumentStore, today: string): CheckContext {
  const entries = new Map(
    listPlan(store, { from: '0000-01-01' }).entries.map(({ entry }) => [entry.id, entry]),
  );
  return {
    recipes: new Set(readAllRecipes(store).recipes.map(({ recipe }) => recipe.id)),
    meals: new Set(getSettings(store).meals.map((meal) => meal.id)),
    entries,
    leftovers: new Set(
      listPantry(store).items.flatMap(({ item }) => (item.leftover === undefined ? [] : [item.id])),
    ),
    people: new Set(allPeople(store).map((person) => person.id)),
    today,
  };
}

/**
 * Command `proposal.create`: plans the free places among `slots` and stores the proposal. A place
 * with an entry is `slot-taken`, one without a candidate `no-match`; nothing is stored then.
 */
export function createPlanProposal(
  store: DocumentStore,
  ctx: CommandContext,
  input: CreateInput,
  today: string,
): CommandResult<CreateProposalResponse> {
  const settings = getSettings(store);
  const everyone = allPeople(store);
  const findings: Finding[] = [];
  if (input.slots.length === 0) findings.push({ level: 'error', path: 'slots', code: 'no-slots' });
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
  const places = [...new Map(input.slots.map((s) => [`${s.date}/${s.mealId}`, s])).values()];
  const last =
    places
      .map((s) => s.date)
      .sort(compareText)
      .at(-1) ?? today;
  const plan = listPlan(store, {
    from: addDays(today, -LOOKAROUND_DAYS),
    to: addDays(last, LOOKAROUND_DAYS),
  }).entries.map(({ entry }) => entry);
  const taken = new Set(plan.map((entry) => `${entry.date}/${entry.mealId}`));
  const dropped: CreateProposalResponse['dropped'] = [];
  const slots: Slot[] = [];
  for (const place of places) {
    if (taken.has(`${place.date}/${place.mealId}`)) {
      dropped.push({ ...place, code: 'slot-taken' });
    } else {
      slots.push({ ...place, personIds: people.map((p) => p.id), persons });
    }
  }
  const first = slots[0];
  const result = planSlots({
    slots,
    recipes: readAllRecipes(store).recipes.map(({ recipe }) => recipe),
    people: everyone,
    ratings: listRatings(store, {}).map(({ rating }) => rating),
    pantry: listPantry(store).items.map(({ item }) => item),
    products: listProducts(store).products.map(({ product }) => product),
    foods: new Map(listFoods(store).foods.map(({ food }) => [food.id, food])),
    plan,
    settings,
    today,
    occasionsOf: occasionsNear(store, settings),
    seed: input.seed ?? (first === undefined ? 0 : seedOf(first.date, first.mealId)),
  });
  dropped.push(...result.dropped.map((place) => ({ ...place, code: 'no-match' as const })));
  if (result.proposal === undefined) {
    return { ok: true, value: { id: null, version: null, proposal: null, dropped } };
  }
  const saved = saveProposal(store, ctx, result.proposal, {});
  if (!saved.ok) return saved;
  return { ok: true, value: { ...saved.value, proposal: result.proposal, dropped } };
}

/** Command `proposal.create` for a finished proposal: stores it with the versions of the entries it names and where it came from. */
export function saveProposal(
  store: DocumentStore,
  ctx: CommandContext,
  proposal: PlanProposal,
  entryVersions: Readonly<Record<string, number>>,
  from?: ProposalFrom,
): CommandResult<{ id: string; version: number }> {
  const id = ctx.newId();
  const doc: PlanProposalDoc = {
    id,
    createdAt: ctx.now,
    proposal,
    entryVersions: { ...entryVersions },
    ...(from === undefined ? {} : { from }),
  };
  const written = store.write({ command: 'proposal.create', by: ctx.by, at: ctx.now }, [
    { type: 'put', kind: 'plan-proposal', id, expectedVersion: null, data: doc },
  ]);
  if (!written.ok) return conflictOf(written);
  return { ok: true, value: { id, version: written.documents[0]?.version ?? 1 } };
}

/** Whether a proposal created at `createdAt` is older than PROPOSAL_KEEP_DAYS at `now`. */
export function isExpired(createdAt: string, now: string): boolean {
  return Date.parse(now) - Date.parse(createdAt) > PROPOSAL_KEEP_DAYS * DAY_MS;
}

/** Open proposals younger than 14 days, newest first. */
export function listProposals(store: DocumentStore, now: string): ProposalSummary[] {
  return store
    .list('plan-proposal')
    .flatMap((stored) => {
      const parsed = planProposalDocSchema.safeParse(stored.data);
      if (!parsed.success || isExpired(parsed.data.createdAt, now)) return [];
      const { id, createdAt, proposal } = parsed.data;
      return [
        {
          id,
          version: stored.version,
          createdAt,
          source: proposal.source,
          changes: proposal.changes.length,
        },
      ];
    })
    .sort((a, b) => compareText(b.createdAt, a.createdAt) || compareText(a.id, b.id));
}

/** The titles of the recipes a proposal and the entries it names refer to. */
function titlesOf(
  store: DocumentStore,
  proposal: PlanProposal,
  before: Record<string, PlanEntry>,
): Record<string, string> {
  const wanted = new Set([
    ...proposal.changes.flatMap((c) => (c.op === 'add' && c.recipeId ? [c.recipeId] : [])),
    ...Object.values(before).flatMap((e) => (e.recipeId === undefined ? [] : [e.recipeId])),
  ]);
  return Object.fromEntries(
    readAllRecipes(store).recipes.flatMap(({ recipe }) =>
      wanted.has(recipe.id) ? [[recipe.id, recipe.title]] : [],
    ),
  );
}

/** Reads only: the proposal checked against today's plan, with the entries it names as they are now. */
export function previewProposal(
  store: DocumentStore,
  id: string,
  today: string,
): PreviewProposalResponse | undefined {
  const stored = getProposal(store, id);
  if (stored === undefined) return undefined;
  const { proposal } = stored.doc;
  const ctx = checkContext(store, today);
  const checked = checkProposal(proposal, ctx);
  const before: Record<string, PlanEntry> = {};
  for (const change of proposal.changes) {
    const entry = change.op === 'add' ? undefined : ctx.entries.get(change.entryId);
    if (entry !== undefined) before[entry.id] = entry;
  }
  return {
    id,
    version: stored.version,
    proposal,
    changes: checked.changes.map((change, i) => ({ index: checked.kept[i] ?? 0, change })),
    dropped: checked.dropped,
    before,
    titles: titlesOf(store, proposal, before),
    ...(stored.doc.from === undefined ? {} : { from: stored.doc.from }),
  };
}

/** Command `proposal.discard`: deletes the stored proposal. */
export function discardProposal(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ tx: number }> {
  if (store.get('plan-proposal', id) === undefined) return { ok: false, reason: 'not-found' };
  const result = store.write({ command: 'proposal.discard', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'plan-proposal', id, expectedVersion },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

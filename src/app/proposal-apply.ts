// Command `proposal.apply`: checks a stored or handed-in proposal again and adds, moves and removes the accepted changes in one write (P9, ADR-019).
import type { ApplyProposalResponse } from '../domain/contract/proposals.ts';
import { entryDefaults } from '../domain/model/meal-time.ts';
import type { PlanChange, PlanProposal } from '../domain/model/plan-proposal.ts';
import { planEntrySchema, type PlanEntry, type Settings } from '../domain/model/schema.ts';
import { checkProposal } from '../domain/planner/check.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { checkContext, getProposal } from './proposals.ts';
import { getSettings } from './settings.ts';
import { getCurrentList } from './shopping.ts';

export interface ApplyInput {
  /** `null` applies `proposal` without storing it (M5). */
  id: string | null;
  proposal?: PlanProposal | undefined;
  entryVersions?: Readonly<Record<string, number>> | undefined;
  accept: readonly number[];
  /** Only with `proposal`: entries the user replans or swaps (M5). */
  allowEntryIds?: readonly string[] | undefined;
}

type AddChange = Extract<PlanChange, { op: 'add' }>;

/** The new entry of an `add`; `undefined` when the schema rejects it. */
function newEntry(
  change: AddChange,
  id: string,
  origin: PlanEntry['origin'],
  settings: Settings,
): PlanEntry | undefined {
  const meal = settings.meals.find((m) => m.id === change.mealId);
  const defaults = meal === undefined ? {} : entryDefaults(meal);
  const parsed = planEntrySchema.safeParse({
    ...defaults,
    id,
    date: change.date,
    mealId: change.mealId,
    ...(change.recipeId === undefined ? {} : { recipeId: change.recipeId }),
    ...(change.text === undefined ? {} : { text: change.text }),
    ...(change.leftoverId === undefined ? {} : { leftoverId: change.leftoverId }),
    persons: change.persons ?? change.personIds?.length ?? settings.householdPersons,
    ...(change.personIds === undefined ? {} : { personIds: change.personIds }),
    ...(change.time === undefined ? {} : { time: change.time }),
    cooked: false,
    origin,
  });
  return parsed.success ? parsed.data : undefined;
}

export function applyProposal(
  store: DocumentStore,
  ctx: CommandContext,
  input: ApplyInput,
  today: string,
): CommandResult<ApplyProposalResponse> {
  const stored = input.id === null ? undefined : getProposal(store, input.id);
  if (input.id !== null && stored === undefined) return { ok: false, reason: 'not-found' };
  const proposal = stored?.doc.proposal ?? input.proposal;
  if (proposal === undefined) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'proposal', code: 'required' }],
    };
  }
  const versions = stored?.doc.entryVersions ?? input.entryVersions ?? {};
  const checkCtx = {
    ...checkContext(store, today),
    ...(stored === undefined && input.allowEntryIds !== undefined
      ? { allowEntryIds: new Set(input.allowEntryIds) }
      : {}),
  };
  const checked = checkProposal(proposal, checkCtx);
  const accept = new Set(input.accept);
  const settings = getSettings(store);
  const origin: PlanEntry['origin'] = proposal.source === 'external' ? 'manual' : 'auto';

  const ops: WriteOp[] = [];
  const dates = new Set<string>();
  let applied = 0;
  for (const [i, change] of checked.changes.entries()) {
    if (!accept.has(checked.kept[i] ?? -1)) continue;
    if (change.op === 'add') {
      // What the user chose as a replacement counts as planned by hand (M5).
      const chosen = change.reasons?.some((r) => r.code === 'replacement') ?? false;
      const entry = newEntry(change, ctx.newId(), chosen ? 'manual' : origin, settings);
      if (entry === undefined) continue;
      ops.push({
        type: 'put',
        kind: 'plan-entry',
        id: entry.id,
        expectedVersion: null,
        data: entry,
      });
      dates.add(change.date);
      applied += 1;
      continue;
    }
    const entry = checkCtx.entries.get(change.entryId);
    const doc = store.get('plan-entry', change.entryId);
    const expected = versions[change.entryId];
    // The plan changed since the proposal was made: nothing is applied.
    if (entry === undefined || doc === undefined || expected !== doc.version) {
      return { ok: false, reason: 'conflict', actualVersion: doc?.version ?? null };
    }
    dates.add(entry.date);
    if (change.op === 'remove') {
      ops.push({ type: 'delete', kind: 'plan-entry', id: entry.id, expectedVersion: expected });
    } else {
      const moved: PlanEntry = { ...entry, date: change.date, mealId: change.mealId };
      ops.push({
        type: 'put',
        kind: 'plan-entry',
        id: entry.id,
        expectedVersion: expected,
        data: moved,
      });
      dates.add(change.date);
    }
    applied += 1;
  }
  if (stored !== undefined && input.id !== null) {
    ops.push({
      type: 'delete',
      kind: 'plan-proposal',
      id: input.id,
      expectedVersion: stored.version,
    });
  }
  const list = getCurrentList(store)?.list;
  const shoppingAffected =
    list !== undefined && [...dates].some((date) => date >= list.from && date <= list.to);
  if (ops.length === 0)
    return { ok: true, value: { applied: 0, shoppingAffected: false, tx: null } };
  const result = store.write({ command: 'proposal.apply', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { applied, shoppingAffected, tx: result.tx } };
}

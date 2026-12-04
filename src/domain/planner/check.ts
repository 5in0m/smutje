// Checks a plan proposal from any source against the plan of today: what cannot be applied drops out with a code; pure (P9, ADR-019).
import type { PlanChange, PlanProposal } from '../model/plan-proposal.ts';
import { toCook } from '../model/prepared.ts';
import type { PlanEntry } from '../model/schema.ts';

export type DropCode =
  | 'past'
  | 'unknown-meal'
  | 'unknown-recipe'
  | 'unknown-leftover'
  | 'unknown-person'
  | 'unknown-entry'
  | 'fixed-entry';

export interface CheckContext {
  recipes: ReadonlySet<string>;
  meals: ReadonlySet<string>;
  entries: ReadonlyMap<string, PlanEntry>;
  leftovers: ReadonlySet<string>;
  people: ReadonlySet<string>;
  today: string;
  /** The entry the user replans at (M5); it may be named even when it is `manual`. */
  allowEntryId?: string | undefined;
  /** „Tauschen“ (M5): both entries the user swaps. */
  allowEntryIds?: ReadonlySet<string> | undefined;
}

export interface CheckResult {
  changes: PlanChange[];
  /** Index of each kept change in the proposal. */
  kept: number[];
  dropped: { index: number; code: DropCode }[];
}

function entryCode(
  entryId: string,
  source: PlanProposal['source'],
  ctx: CheckContext,
): DropCode | undefined {
  const entry = ctx.entries.get(entryId);
  if (entry === undefined) return 'unknown-entry';
  if (!toCook(entry) || entry.date < ctx.today) return 'fixed-entry';
  // Only a proposal from outside may name what the household planned by hand (P9).
  const manual = (entry.origin ?? 'manual') === 'manual';
  const allowed = entryId === ctx.allowEntryId || (ctx.allowEntryIds?.has(entryId) ?? false);
  if (manual && source !== 'external' && !allowed) return 'fixed-entry';
  return undefined;
}

function codeOf(
  change: PlanChange,
  source: PlanProposal['source'],
  ctx: CheckContext,
): DropCode | undefined {
  if (change.op === 'remove') return entryCode(change.entryId, source, ctx);
  if (change.date < ctx.today) return 'past';
  if (!ctx.meals.has(change.mealId)) return 'unknown-meal';
  if (change.op === 'move') return entryCode(change.entryId, source, ctx);
  if (change.recipeId !== undefined && !ctx.recipes.has(change.recipeId)) return 'unknown-recipe';
  if (change.leftoverId !== undefined && !ctx.leftovers.has(change.leftoverId)) {
    return 'unknown-leftover';
  }
  if ((change.personIds ?? []).some((id) => !ctx.people.has(id))) return 'unknown-person';
  return undefined;
}

export function checkProposal(p: PlanProposal, ctx: CheckContext): CheckResult {
  const result: CheckResult = { changes: [], kept: [], dropped: [] };
  p.changes.forEach((change, index) => {
    const code = codeOf(change, p.source, ctx);
    if (code === undefined) {
      result.changes.push(change);
      result.kept.push(index);
    } else {
      result.dropped.push({ index, code });
    }
  });
  return result;
}

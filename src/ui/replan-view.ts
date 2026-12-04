// Helpers of „Umplanen“: names and cost of a variant in words, its reasons, the entries to swap with and the proposal of a swap (P9, ADR-019).
import type { PlanEntryEntry } from '../domain/contract/plan.ts';
import type { ReplanResponse } from '../domain/contract/replan.ts';
import type { PlanProposal } from '../domain/model/plan-proposal.ts';
import type { PlanEntry } from '../domain/model/schema.ts';
import { toCook } from '../domain/model/prepared.ts';
import { addDays } from '../domain/model/week.ts';
import { HORIZON_DAYS } from '../domain/planner/replan.ts';
import { de, fill } from './i18n/de.ts';

/** A proposal that is not stored, for the review: applied with `POST /api/plan/proposals/apply`. */
export interface DirectReview {
  proposal: PlanProposal;
  entryVersions: Record<string, number>;
  before: Record<string, PlanEntry>;
  titles: Record<string, string>;
  /** The entry replanned at, or both entries of a swap. */
  allowEntryIds: string[];
}

type Variant = ReplanResponse['variants'][number];
type Reason = NonNullable<PlanProposal['changes'][number]['reasons']>[number];

const KINDS: Record<Variant['kind'], string> = {
  move: de.replan.variantMove,
  chain: de.replan.variantChain,
  drop: de.replan.variantDrop,
};

export const variantName = (variant: Variant): string => KINDS[variant.kind];

/** „nichts sonst ändert sich“ or „{n} weitere Änderungen“: changes beside the entry itself and its replacement. */
export function costText(variant: Variant, entryId: string): string {
  const others = variant.proposal.changes.filter(
    (change) => change.op !== 'add' && change.entryId !== entryId,
  ).length;
  return others === 0 ? de.replan.cost0 : fill(de.replan.costN, { n: others });
}

/** Every reason of the variant in the order of its changes. */
export const variantReasons = (variant: Variant): Reason[] =>
  variant.proposal.changes.flatMap((change) => change.reasons ?? []);

/** Entries within the horizon the user may swap with: not this one, not cooked, not before today. */
export function swapCandidates(
  entries: readonly PlanEntryEntry[],
  target: PlanEntryEntry,
  today: string,
): PlanEntryEntry[] {
  const last = addDays(target.entry.date, HORIZON_DAYS);
  return entries.filter(
    ({ entry }) =>
      entry.id !== target.entry.id && toCook(entry) && entry.date >= today && entry.date <= last,
  );
}

/** Two moves: each entry to the place of the other; both may be planned by hand. */
export function swapProposal(
  a: PlanEntryEntry,
  b: PlanEntryEntry,
): { proposal: PlanProposal; entryVersions: Record<string, number> } {
  return {
    proposal: {
      format: 'smutje.plan-proposal',
      version: 1,
      source: 'planner',
      changes: [
        { op: 'move', entryId: a.entry.id, date: b.entry.date, mealId: b.entry.mealId },
        { op: 'move', entryId: b.entry.id, date: a.entry.date, mealId: a.entry.mealId },
      ],
    },
    entryVersions: { [a.entry.id]: a.version, [b.entry.id]: b.version },
  };
}

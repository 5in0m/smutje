// Helpers of „Planen lassen“ and the proposal review: the places to plan, changes grouped by day with titles, texts of dropped changes (P9, ADR-019).
import type { PreviewProposalResponse } from '../domain/contract/proposals.ts';
import type { PlanChange } from '../domain/model/plan-proposal.ts';
import type { PlanEntry, Settings } from '../domain/model/schema.ts';
import { freeSlots } from '../domain/planner/free-slots.ts';
import { de, fill } from './i18n/de.ts';
import { dayLabel } from './plan-form.ts';

type Place = { date: string; mealId: string };
type DropCode = PreviewProposalResponse['dropped'][number]['code'];

export const placeKey = (place: Place): string => `${place.date}/${place.mealId}`;

/** The free places of a week; this week only from today on. */
export function weekPlaces(
  days: readonly string[],
  today: string,
  settings: Pick<Settings, 'meals'>,
  entries: readonly Pick<PlanEntry, 'date' | 'mealId'>[],
): Place[] {
  const from = days.find((date) => date >= today);
  const to = days.at(-1);
  if (from === undefined || to === undefined) return [];
  return freeSlots(entries, settings, from, to);
}

const DROPS: Record<DropCode, string> = {
  past: de.proposal.drop.past,
  'unknown-meal': de.proposal.drop.unknownMeal,
  'unknown-recipe': de.proposal.drop.unknownRecipe,
  'unknown-leftover': de.proposal.drop.unknownLeftover,
  'unknown-person': de.proposal.drop.unknownPerson,
  'unknown-entry': de.proposal.drop.unknownEntry,
  'fixed-entry': de.proposal.drop.fixedEntry,
};

export const dropText = (code: DropCode): string =>
  fill(de.proposal.droppedChange, { reason: DROPS[code] });

/** Where a proposal from outside came from; nothing for Smutje's own planner and AI (ADR-037). */
export function originText(
  preview: Pick<PreviewProposalResponse, 'proposal' | 'from'>,
): string | undefined {
  const { from } = preview;
  if (from?.channel === 'mcp' && from.keyName !== undefined) {
    return fill(de.proposal.fromKey, { name: from.keyName });
  }
  if (from?.channel === 'paste') return de.proposal.fromPaste;
  return preview.proposal.source === 'external' ? de.proposal.fromExternal : undefined;
}

export interface ReviewItem {
  index: number;
  op: PlanChange['op'];
  title: string;
  /** „Montag, 23.11., Abend“ */
  place: string;
  /** Only for `move`: where the entry is now. */
  from?: string;
  reasons: NonNullable<PlanChange['reasons']>;
  /** Free text of the AI or of someone outside (M6). */
  reason?: string;
}

function placeText(date: string, mealId: string, settings: Pick<Settings, 'meals'>): string {
  const meal = settings.meals.find((m) => m.id === mealId)?.name ?? mealId;
  return fill(de.plan.autoPlace, { day: dayLabel(date), meal });
}

const titleOf = (
  item: { recipeId?: string | undefined; text?: string | undefined },
  titles: Readonly<Record<string, string>>,
): string =>
  (item.recipeId === undefined ? undefined : titles[item.recipeId]) ??
  item.text ??
  de.plan.unknownRecipe;

/** The applicable changes by day (a `remove` on the day of its entry), in the order of the proposal within a day. */
export function reviewDays(
  preview: Pick<PreviewProposalResponse, 'changes' | 'before' | 'titles'>,
  settings: Pick<Settings, 'meals'>,
): { date: string; items: ReviewItem[] }[] {
  const days = new Map<string, ReviewItem[]>();
  for (const { index, change } of preview.changes) {
    const before = change.op === 'add' ? undefined : preview.before[change.entryId];
    const date = change.op === 'remove' ? (before?.date ?? '') : change.date;
    const mealId = change.op === 'remove' ? (before?.mealId ?? '') : change.mealId;
    const item: ReviewItem = {
      index,
      op: change.op,
      title: titleOf(change.op === 'add' ? change : (before ?? {}), preview.titles),
      place: placeText(date, mealId, settings),
      reasons: change.reasons ?? [],
      ...(change.reason === undefined ? {} : { reason: change.reason }),
      ...(change.op === 'move' && before !== undefined
        ? { from: placeText(before.date, before.mealId, settings) }
        : {}),
    };
    days.set(date, [...(days.get(date) ?? []), item]);
  }
  return [...days.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, items]) => ({ date, items }));
}

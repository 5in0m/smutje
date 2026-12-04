// Helpers of „Frag Smutje“: the places to choose with the next free one ticked, and what the answer of the server means for the sheet (M6, ADR-039).
import type { PlanAskResponse } from '../domain/contract/plan-ask.ts';
import { invalidResponse } from '../domain/contract/recipes.ts';
import { de, fill } from './i18n/de.ts';
import { placeKey } from './proposal-view.ts';

type Place = { date: string; mealId: string };

/** Keys of the places ticked at first: the next free one, if there is one. */
export const defaultPicked = (places: readonly Place[]): string[] =>
  places.slice(0, 1).map(placeKey);

export type AskOutcome =
  | { kind: 'review'; id: string; comment: string | undefined; note: string | undefined }
  | { kind: 'text'; text: string; note: string | undefined }
  | { kind: 'error'; text: string };

/**
 * A stored proposal goes to the review; a pure answer is shown as text; nothing fitting is `ask.none`.
 * `note` says how many suggestions of the AI did not fit.
 */
export function askOutcome(answer: PlanAskResponse): AskOutcome {
  if (!answer.ok) return { kind: 'error', text: de.ask.failed };
  const note = answer.dropped > 0 ? fill(de.ask.dropped, { n: answer.dropped }) : undefined;
  if (answer.id !== null) {
    return { kind: 'review', id: answer.id, comment: answer.comment ?? undefined, note };
  }
  return { kind: 'text', text: answer.comment ?? de.ask.none, note };
}

/** The message for an answer that is not 200: switched off, no place left, no connection. */
export function askErrorText(status: number, body: unknown): string {
  const invalid = invalidResponse.safeParse(body);
  const codes = invalid.success ? invalid.data.findings.map((finding) => finding.code) : [];
  if (status === 422 && codes.includes('ai-planning-off')) return de.ask.off;
  if (status === 422 && codes.includes('no-slots')) return de.ask.none;
  return de.errors.network;
}

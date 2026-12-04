// Helpers of „Mit eigenem Chat planen“: the free evenings of the next 7 days ticked at first, and what a failed answer of the server means (Z4, ADR-037).
import { PASTE_FAILURES } from '../domain/contract/assistant.ts';
import { invalidResponse } from '../domain/contract/recipes.ts';
import type { PlanEntry, Settings } from '../domain/model/schema.ts';
import { addDays } from '../domain/model/week.ts';
import { freeSlots } from '../domain/planner/free-slots.ts';
import { de, fill } from './i18n/de.ts';

type Place = { date: string; mealId: string };

export const CHAT_DAYS = 7;
/** The meal ticked at first. */
export const CHAT_DEFAULT_MEAL = 'abend';

/** The free places from today for the next 7 days. */
export const chatPlaces = (
  entries: readonly Pick<PlanEntry, 'date' | 'mealId'>[],
  settings: Pick<Settings, 'meals'>,
  today: string,
): Place[] => freeSlots(entries, settings, today, addDays(today, CHAT_DAYS - 1));

/** Keys `date/mealId` of the free evenings. */
export const defaultChatPicked = (places: readonly Place[]): string[] =>
  places.filter((place) => place.mealId === CHAT_DEFAULT_MEAL).map((p) => `${p.date}/${p.mealId}`);

const failureOf = (body: unknown): { code: string; paths: string[] } | undefined => {
  const invalid = invalidResponse.safeParse(body);
  const first = invalid.success ? invalid.data.findings[0] : undefined;
  if (first === undefined || !invalid.success) return undefined;
  return { code: first.code, paths: invalid.data.findings.map((finding) => finding.path) };
};

/** The sentence for a pasted answer that was not stored. */
export function pasteErrorText(status: number, body: unknown): string {
  const failure = status === 422 ? failureOf(body) : undefined;
  const code = PASTE_FAILURES.find((known) => known === failure?.code);
  if (code === undefined || failure === undefined) return de.errors.network;
  if (code === 'invalid') {
    const paths = failure.paths.map((path) => (path === '' ? '–' : path)).join(', ');
    return fill(de.chat.error.invalid, { paths });
  }
  return de.chat.error[code];
}

/** The sentence for a text that could not be built: no free place, or no connection. */
export function contextErrorText(status: number, body: unknown): string {
  return status === 422 && failureOf(body)?.code === 'no-slots' ? de.ask.none : de.errors.network;
}

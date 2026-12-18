// The shopping list for the shortcut „Einkauf nach Erinnerungen“: open lines with titles out, checked keys in; the messages for the phone live here (T8, ADR-025, ADR-032).
import type {
  RemindersCheckedResponse,
  RemindersListResponse,
} from '../domain/contract/reminders.ts';
import { MAX_REMINDER_LINES } from '../domain/contract/reminders.ts';
import { measuresOf } from '../domain/foods/measures.ts';
import { lineState } from '../domain/model/shopping.ts';
import { shoppingLineTitle } from '../domain/model/shopping-title.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { checkLines } from './check-lines.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { getCurrentList, listEvents } from './shopping.ts';

/** German on purpose: the shortcut has no interface of Smutje and shows the message as it is. */
export const REMINDER_MESSAGES = {
  checked: '{n} abgehakt.',
  nothing: 'Nichts Neues abgehakt.',
  otherList: 'Inzwischen gibt es einen neuen Einkaufszettel. Bitte die Liste neu holen.',
  conflict: '{n} Zeilen haben einen Konflikt; bitte in Smutje klären.',
} as const;

const withCount = (text: string, n: number): string => text.replace('{n}', String(n));

/**
 * Only lines still planned, titled as on the list (amount, unit, name; packs with their fill), in
 * the order of the list, at most 500. Never products, prices, stores or persons.
 */
export function remindersList(store: DocumentStore): RemindersListResponse {
  const current = getCurrentList(store);
  if (current === undefined) return { listId: null, lines: [] };
  const events = listEvents(store, current.list.id).map((entry) => entry.event);
  const foods = new Map(listFoods(store).foods.map(({ food }) => [food.id, food]));
  const lines = current.list.lines
    .filter((line) => lineState(events.filter((e) => e.key === line.key)).status === 'planned')
    .slice(0, MAX_REMINDER_LINES)
    .map((line) => ({
      key: line.key,
      title: shoppingLineTitle(
        line,
        measuresOf(line.foodId === undefined ? undefined : foods.get(line.foodId)).piece,
      ),
    }));
  return { listId: current.list.id, lines };
}

/** The message for a report: how many were checked, else „Nichts Neues“, plus conflicts if any. */
export function checkedMessage(counts: { accepted: number; conflict: number }): string {
  const parts = [
    counts.accepted > 0
      ? withCount(REMINDER_MESSAGES.checked, counts.accepted)
      : REMINDER_MESSAGES.nothing,
  ];
  if (counts.conflict > 0) parts.push(withCount(REMINDER_MESSAGES.conflict, counts.conflict));
  return parts.join(' ');
}

export type ReportCheckedAnswer =
  | { ok: true; value: RemindersCheckedResponse }
  | { ok: false; reason: 'other-list'; message: string }
  | { ok: false; reason: 'conflict' };

/** Reports checked reminders as bought (`via: 'reminders'`); a second report of the same keys changes nothing. */
export function reportChecked(
  store: DocumentStore,
  ctx: CommandContext,
  input: { listId: string; keys: readonly string[] },
): ReportCheckedAnswer {
  const result = checkLines(store, { ...input, via: 'reminders' }, ctx);
  if (!result.ok) {
    if (result.reason === 'other-list') {
      return { ok: false, reason: 'other-list', message: REMINDER_MESSAGES.otherList };
    }
    // Only a write that raced another one ends here; the shortcut simply tries again later.
    return { ok: false, reason: 'conflict' };
  }
  const counts = {
    accepted: result.value.accepted.length,
    already: result.value.already.length,
    unknown: result.value.unknown.length,
    conflict: result.value.conflict.length,
  };
  return { ok: true, value: { ...counts, message: checkedMessage(counts) } };
}

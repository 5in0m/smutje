// Lines checked outside Smutje (Reminders via shortcut, later Google Tasks) become „gekauft“: idempotent over the state of the line, only planned → bought, all in one command over the path of `shopping.send-events` (T8, ADR-025, ADR-013, ADR-017).
import type { DeviceEvent } from '../domain/contract/shopping.ts';
import type { ShoppingEventVia } from '../domain/model/schema.ts';
import { lineState } from '../domain/model/shopping.ts';
import type { DocumentStore } from '../domain/ports.ts';
import type { CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { sendShoppingEvents } from './shopping-events.ts';
import { getCurrentList, listEvents } from './shopping.ts';

/** The keys of a report, sorted into what happened to them; each key appears once. */
export interface CheckLinesResult {
  /** Now bought. */
  accepted: string[];
  /** Bought before, or settled in Smutje as not bought or dropped: nothing changes. */
  already: string[];
  /** No such line on the current list. */
  unknown: string[];
  /** Two devices disagree; only Smutje resolves it. */
  conflict: string[];
}

export type CheckLinesAnswer =
  CommandResult<CheckLinesResult & { tx: number | null }> | { ok: false; reason: 'other-list' };

/**
 * Reports `keys` of list `listId` as bought. Not the current list → `other-list`. A key twice counts
 * once. The device sends no event ids; the server makes them, and a second report of the same keys
 * finds them bought (`already`), so it changes nothing.
 */
export function checkLines(
  store: DocumentStore,
  input: {
    listId: string;
    keys: readonly string[];
    via: Exclude<ShoppingEventVia, 'basket'>;
  },
  ctx: CommandContext,
): CheckLinesAnswer {
  const current = getCurrentList(store);
  if (current === undefined || current.list.id !== input.listId) {
    return { ok: false, reason: 'other-list' };
  }
  const lineKeys = new Set(current.list.lines.map((line) => line.key));
  const events = listEvents(store, current.list.id).map((entry) => entry.event);
  const result: CheckLinesResult = { accepted: [], already: [], unknown: [], conflict: [] };
  const toSend: DeviceEvent[] = [];
  for (const key of new Set(input.keys)) {
    if (!lineKeys.has(key)) {
      result.unknown.push(key);
      continue;
    }
    const { status, heads } = lineState(events.filter((event) => event.key === key));
    if (status === 'conflict') {
      result.conflict.push(key);
      continue;
    }
    // From outside only planned → bought; anything else was decided in Smutje (ADR-025).
    if (status !== 'planned') {
      result.already.push(key);
      continue;
    }
    toSend.push({
      id: ctx.newId(),
      listId: current.list.id,
      key,
      basedOn: heads[0]?.id ?? null,
      status: 'bought',
      at: ctx.now,
    });
  }
  if (toSend.length === 0) return { ok: true, value: { ...result, tx: null } };
  const sent = sendShoppingEvents(store, ctx, toSend, {
    via: input.via,
    command: 'shopping.check-lines',
  });
  if (!sent.ok) return sent;
  for (const entry of sent.value.results) {
    const key = toSend.find((event) => event.id === entry.eventId)?.key ?? '';
    // Checked above against the same state; should one still be refused, Smutje has to look at it.
    (entry.result === 'accepted' ? result.accepted : result.conflict).push(key);
  }
  return { ok: true, value: { ...result, tx: sent.value.tx } };
}

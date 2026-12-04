// Undo and redo: writes back the state before a command, as a new command `undo:<tx>` (ARCHITECTURE.md §5, ADR-003).
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';

/**
 * Commands that must not be undone: `create-account` would leave an account without its person;
 * the AI settings, the budget and the household settings may only be changed by admin, but every
 * account may undo (ADR-029, ADR-032).
 */
export const NOT_UNDOABLE: readonly string[] = [
  'create-account',
  'ai.endpoint',
  'ai.key',
  'ai.key-delete',
  'ai.models',
  'ai.model',
  'settings.ai-budget',
  'settings.update',
  // The subscribed calendar: set only by admin, read again by the scheduler (T5).
  'feed.set',
  'feed.refresh',
  // Google (T6): set and disconnected only by admin, written by the scheduler.
  'connection.set',
  'connection.disconnect',
  'calendar-sync.update',
  'calendar-change.record',
];

/**
 * Only if every document of `tx` is still as the command left it; otherwise `conflict`.
 * Redo is `undoTx` on the tx of the undo.
 */
export function undoTx(
  store: DocumentStore,
  ctx: CommandContext,
  tx: number,
): CommandResult<{ tx: number }> {
  const changes = store.changesOfTx(tx);
  const first = changes[0];
  if (first === undefined || NOT_UNDOABLE.includes(first.command)) {
    return { ok: false, reason: 'not-found' };
  }
  const ops: WriteOp[] = [...changes].reverse().map((change): WriteOp => {
    const { kind, id, before, after } = change;
    if (before === null) {
      // Created by the command; `after` is set, because a change has a before or an after.
      return { type: 'delete', kind, id, expectedVersion: after?.version ?? 0 };
    }
    return { type: 'put', kind, id, expectedVersion: after?.version ?? null, data: before.data };
  });
  const result = store.write({ command: `undo:${String(tx)}`, by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

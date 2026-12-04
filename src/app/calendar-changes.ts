// Changes from the calendar „Smutje“ that wait for a tap: list with their target in Smutje, record (scheduler), discard; applying is in calendar-change-apply.ts (T6, P13, ADR-019, ADR-040).
import {
  calendarChangeSchema,
  type CalendarChange,
  type ConnectionId,
} from '../domain/calendar/connection.ts';
import { MAX_PENDING_CHANGES, type ExternalChange } from '../domain/calendar/sync.ts';
import type { DocumentKind, DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';

/** What a key of the calendar stands for in Smutje. */
export type ChangeTarget =
  | { kind: 'meal' | 'trip' | 'occasion'; docKind: DocumentKind; id: string; date?: string }
  | { kind: 'read-only' }
  | { kind: 'new' };

const DATE_SUFFIX = /^(.+)-(\d{4}-\d{2}-\d{2})$/;

/** `meal-<id>`, `trip-<id>-<date>`, `occasion-<id>-<date>`; birthdays, holidays and feed events only read; `remote-…` is new. */
export function targetOf(key: string): ChangeTarget {
  if (key.startsWith('remote-')) return { kind: 'new' };
  if (key.startsWith('meal-')) return { kind: 'meal', docKind: 'plan-entry', id: key.slice(5) };
  for (const [prefix, kind, docKind] of [
    ['trip-', 'trip', 'shopping-trip'],
    ['occasion-', 'occasion', 'occasion'],
  ] as const) {
    if (!key.startsWith(prefix)) continue;
    const match = DATE_SUFFIX.exec(key.slice(prefix.length));
    if (match?.[1] !== undefined && match[2] !== undefined) {
      return { kind, docKind, id: match[1], date: match[2] };
    }
  }
  return { kind: 'read-only' };
}

/** The version of the target now; null without one. */
export function targetVersion(store: DocumentStore, key: string): number | null {
  const target = targetOf(key);
  if (target.kind === 'read-only' || target.kind === 'new') return null;
  return store.get(target.docKind, target.id)?.version ?? null;
}

export interface ChangeEntry {
  change: CalendarChange;
  version: number;
}

/** The waiting changes of a connection (all without one), oldest first. */
export function openChanges(store: DocumentStore, connection?: ConnectionId): ChangeEntry[] {
  const list: ChangeEntry[] = [];
  for (const doc of store.list('calendar-change')) {
    const parsed = calendarChangeSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    if (connection !== undefined && parsed.data.connection !== connection) continue;
    list.push({ change: parsed.data, version: doc.version });
  }
  return list.sort(
    (a, b) =>
      a.change.seenAt.localeCompare(b.change.seenAt) || a.change.id.localeCompare(b.change.id),
  );
}

export type ChangeStatus = 'ok' | 'read-only' | 'changed-meanwhile' | 'recipe-to-text';

/** Whether a tap on „Übernehmen“ can work, and what the page says about it. */
export function changeStatus(store: DocumentStore, change: CalendarChange): ChangeStatus {
  const target = targetOf(change.change.key);
  if (target.kind === 'read-only') return 'read-only';
  if (target.kind === 'new') return 'ok';
  const doc = store.get(target.docKind, target.id);
  if (doc === undefined || doc.version !== change.targetVersion) return 'changed-meanwhile';
  if (target.kind === 'meal' && change.change.after !== undefined) {
    const renamed = change.change.before?.summary !== change.change.after.summary;
    const data = doc.data as { recipeId?: unknown };
    if (renamed && typeof data.recipeId === 'string') return 'recipe-to-text';
  }
  return 'ok';
}

/**
 * Command `calendar-change.record` (scheduler, not undoable): a new change of a key replaces the
 * waiting one; beyond MAX_PENDING_CHANGES nothing new is recorded (`full`).
 */
export function recordChanges(
  store: DocumentStore,
  ctx: CommandContext,
  connection: ConnectionId,
  changes: readonly ExternalChange[],
): CommandResult<{ recorded: number; full: boolean }> {
  if (changes.length === 0) return { ok: true, value: { recorded: 0, full: false } };
  const open = openChanges(store, connection);
  const byKey = new Map(open.map((entry) => [entry.change.change.key, entry]));
  let count = open.length;
  let full = false;
  let recorded = 0;
  const ops: WriteOp[] = [];
  for (const change of changes) {
    const old = byKey.get(change.key);
    if (old === undefined && count >= MAX_PENDING_CHANGES) {
      full = true;
      continue;
    }
    if (old !== undefined) {
      ops.push({
        type: 'delete',
        kind: 'calendar-change',
        id: old.change.id,
        expectedVersion: old.version,
      });
      byKey.delete(change.key);
    } else count += 1;
    const id = ctx.newId();
    // A second change of the same key keeps the version Smutje had at the first one.
    const version = old?.change.targetVersion ?? targetVersion(store, change.key);
    const data: CalendarChange = {
      id,
      connection,
      change,
      targetVersion: version,
      seenAt: ctx.now,
    };
    ops.push({ type: 'put', kind: 'calendar-change', id, expectedVersion: null, data });
    recorded += 1;
  }
  if (ops.length === 0) return { ok: true, value: { recorded: 0, full } };
  const result = store.write({ command: 'calendar-change.record', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { recorded, full } };
}

/** Command `calendar-change.discard` (every account, undoable): the next run writes Smutje's state back. */
export function discardChange(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
): CommandResult<{ tx: number }> {
  const doc = store.get('calendar-change', id);
  if (doc === undefined) return { ok: false, reason: 'not-found' };
  const result = store.write({ command: 'calendar-change.discard', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'calendar-change', id, expectedVersion: doc.version },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

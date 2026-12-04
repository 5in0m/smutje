// Deletes change entries older than the kept period, so the change log does not grow forever (ADR-033).
import type { DatabaseSync } from 'node:sqlite';

export const CHANGES_KEEP_DAYS = 30;

/** Deletes change entries with `at` before `beforeIso`; returns how many. */
export function pruneChanges(db: DatabaseSync, beforeIso: string): number {
  const { changes } = db.prepare('DELETE FROM changes WHERE at < ?').run(beforeIso);
  return Number(changes);
}

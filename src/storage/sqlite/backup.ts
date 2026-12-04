// Consistent copies of the database file with `VACUUM INTO`, daily, before migrations and before a key change (ARCHITECTURE.md §6, ADR-003, ADR-033).
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

export const BACKUP_PATTERN = /^smutje-\d{4}-\d{2}-\d{2}\.db$/;

function copyTo(db: DatabaseSync, dir: string, name: string): string {
  mkdirSync(dir, { recursive: true });
  const target = join(dir, name);
  rmSync(target, { force: true });
  db.prepare('VACUUM INTO ?').run(target);
  return target;
}

function assertDate(today: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today))
    throw new RangeError('today must be a date like 2026-11-19');
}

/** Writes `smutje-<today>.db` and keeps only the `keep` newest daily copies. */
export function backupDatabase(db: DatabaseSync, dir: string, today: string, keep = 7): string {
  assertDate(today);
  const target = copyTo(db, dir, `smutje-${today}.db`);
  const daily = readdirSync(dir)
    .filter((name) => BACKUP_PATTERN.test(name))
    .sort();
  for (const name of daily.slice(0, Math.max(0, daily.length - keep)))
    rmSync(join(dir, name), { force: true });
  return target;
}

/** Writes `smutje-<today>-v<fromVersion>.db`; these copies are never cleaned up. */
export function backupBeforeMigration(
  db: DatabaseSync,
  dir: string,
  today: string,
  fromVersion: number,
): string {
  assertDate(today);
  if (!Number.isInteger(fromVersion) || fromVersion < 0)
    throw new RangeError('fromVersion must be a whole number');
  return copyTo(db, dir, `smutje-${today}-v${String(fromVersion)}.db`);
}

/** Writes `smutje-<today>-rotate.db` with the old key before rotate-key; never cleaned up (ADR-033). */
export function backupBeforeRotate(db: DatabaseSync, dir: string, today: string): string {
  assertDate(today);
  return copyTo(db, dir, `smutje-${today}-rotate.db`);
}

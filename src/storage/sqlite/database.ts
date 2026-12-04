// Opens the SQLite file and applies numbered migrations (ARCHITECTURE.md §6, ADR-003).
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA synchronous = NORMAL');
  return db;
}

function readUserVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get();
  const value = row?.['user_version'];
  return typeof value === 'number' ? value : 0;
}

/** Runs every missing migration in its own transaction; `beforeMigrate` gets the old version of an existing database. */
export function migrate(
  db: DatabaseSync,
  migrations: readonly string[],
  beforeMigrate?: (fromVersion: number) => void,
): { from: number; to: number } {
  const from = readUserVersion(db);
  if (from > migrations.length)
    throw new Error('The database is newer than this version of Smutje.');
  if (from === migrations.length) return { from, to: from };
  if (from > 0) beforeMigrate?.(from);
  migrations.slice(from).forEach((sql, offset) => {
    db.exec('BEGIN');
    try {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${String(from + offset + 1)}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  });
  return { from, to: migrations.length };
}

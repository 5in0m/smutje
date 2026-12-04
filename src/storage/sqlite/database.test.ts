// Tests opening the database and running migrations (ADR-003).
import { describe, expect, it, vi } from 'vitest';
import { migrate, openDatabase } from './database.ts';
import { migrations } from './migrations.ts';

const n = migrations.length;

function tableNames(db: ReturnType<typeof openDatabase>): string[] {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((row) => String(row['name']));
}

describe('migrate', () => {
  it('creates the tables on an empty database', () => {
    const db = openDatabase(':memory:');
    expect(migrate(db, migrations)).toEqual({ from: 0, to: n });
    expect(tableNames(db)).toEqual(
      expect.arrayContaining([
        'documents',
        'changes',
        'meta',
        'accounts',
        'sessions',
        'login_attempts',
      ]),
    );
  });

  it('does nothing the second time', () => {
    const db = openDatabase(':memory:');
    migrate(db, migrations);
    const before = vi.fn();
    expect(migrate(db, migrations, before)).toEqual({ from: n, to: n });
    expect(before).not.toHaveBeenCalled();
  });

  it('refuses a database that is newer than the migrations', () => {
    const db = openDatabase(':memory:');
    db.exec(`PRAGMA user_version = ${String(n + 1)}`);
    expect(() => migrate(db, migrations)).toThrow(
      'The database is newer than this version of Smutje.',
    );
  });

  it('calls beforeMigrate with the old version when another migration is added', () => {
    const db = openDatabase(':memory:');
    migrate(db, migrations);
    const before = vi.fn();
    const result = migrate(db, [...migrations, 'CREATE TABLE extra (x INTEGER) STRICT;'], before);
    expect(result).toEqual({ from: n, to: n + 1 });
    expect(before).toHaveBeenCalledExactlyOnceWith(n);
    expect(tableNames(db)).toContain('extra');
  });

  it('does not call beforeMigrate for a new database', () => {
    const before = vi.fn();
    migrate(openDatabase(':memory:'), migrations, before);
    expect(before).not.toHaveBeenCalled();
  });

  it('rolls a failing migration back and keeps the version', () => {
    const db = openDatabase(':memory:');
    migrate(db, migrations);
    expect(() => migrate(db, [...migrations, 'CREATE TABLE half (x INTEGER); NOT SQL;'])).toThrow();
    expect(tableNames(db)).not.toContain('half');
    expect(migrate(db, migrations)).toEqual({ from: n, to: n });
  });
});

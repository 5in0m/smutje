// Tests the daily, pre-migration and pre-rotation database copies (ADR-003, ADR-033).
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backupBeforeMigration, backupBeforeRotate, backupDatabase } from './backup.ts';
import { migrate, openDatabase } from './database.ts';
import { migrations } from './migrations.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'smutje-backup-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function source() {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  db.prepare("INSERT INTO meta (key, value) VALUES ('probe', 'ja')").run();
  return db;
}

describe('backupDatabase', () => {
  it('writes a copy that opens and holds the data', () => {
    const path = backupDatabase(source(), join(dir, 'sub', 'dir'), '2026-11-19');
    expect(path).toBe(join(dir, 'sub', 'dir', 'smutje-2026-11-19.db'));
    const copy = openDatabase(path);
    expect(copy.prepare("SELECT value FROM meta WHERE key = 'probe'").get()?.['value']).toBe('ja');
    copy.close();
  });

  it('keeps the seven newest of eight days', () => {
    const db = source();
    for (let day = 1; day <= 8; day++) backupDatabase(db, dir, `2026-11-0${String(day)}`);
    const files = readdirSync(dir).sort();
    expect(files).toHaveLength(7);
    expect(files).not.toContain('smutje-2026-11-01.db');
    expect(files).toContain('smutje-2026-11-08.db');
  });

  it('overwrites the copy of the same day', () => {
    const db = source();
    backupDatabase(db, dir, '2026-11-19');
    db.prepare("UPDATE meta SET value = 'nein' WHERE key = 'probe'").run();
    const path = backupDatabase(db, dir, '2026-11-19');
    const copy = openDatabase(path);
    expect(copy.prepare("SELECT value FROM meta WHERE key = 'probe'").get()?.['value']).toBe(
      'nein',
    );
    copy.close();
    expect(readdirSync(dir)).toHaveLength(1);
  });

  it('leaves pre-migration copies alone when cleaning up', () => {
    const db = source();
    backupBeforeMigration(db, dir, '2026-11-08', 1);
    for (let day = 1; day <= 8; day++) backupDatabase(db, dir, `2026-11-0${String(day)}`);
    expect(existsSync(join(dir, 'smutje-2026-11-08-v1.db'))).toBe(true);
  });

  it('writes a copy before a key change and leaves it alone when cleaning up', () => {
    const db = source();
    expect(backupBeforeRotate(db, dir, '2026-11-08')).toBe(
      join(dir, 'smutje-2026-11-08-rotate.db'),
    );
    for (let day = 1; day <= 8; day++) backupDatabase(db, dir, `2026-11-0${String(day)}`);
    expect(existsSync(join(dir, 'smutje-2026-11-08-rotate.db'))).toBe(true);
  });

  it('refuses a date that is not a date', () => {
    expect(() => backupDatabase(source(), dir, '../evil')).toThrow(RangeError);
    expect(() => backupBeforeMigration(source(), dir, '../evil', 1)).toThrow(RangeError);
    expect(() => backupBeforeRotate(source(), dir, '../evil')).toThrow(RangeError);
  });
});

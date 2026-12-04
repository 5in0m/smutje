// Tests deleting change entries before a point in time (ADR-033).
import { expect, it } from 'vitest';
import { migrate, openDatabase } from './database.ts';
import { migrations } from './migrations.ts';
import { pruneChanges } from './prune-changes.ts';

it('deletes entries before the limit and keeps the one at the limit', () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const insert = db.prepare(
    "INSERT INTO changes (tx, at, by, command, kind, id, version) VALUES (1, ?, 'test', 'recipe.create', 'recipe', ?, 1)",
  );
  insert.run('2026-10-21T23:59:59.000Z', 'a');
  insert.run('2026-10-22T00:00:00.000Z', 'b');
  expect(pruneChanges(db, '2026-10-22T00:00:00.000Z')).toBe(1);
  expect(
    db
      .prepare('SELECT id FROM changes')
      .all()
      .map((row) => row['id']),
  ).toEqual(['b']);
  expect(pruneChanges(db, '2026-10-22T00:00:00.000Z')).toBe(0);
});

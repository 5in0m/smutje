// Tests the change list for syncing devices: since, lastSeq and the limit of 500 (ARCHITECTURE.md §5).
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { changesSince, MAX_CHANGES } from './changes.ts';

const AT = '2026-11-19T10:00:00.000Z';
let store: DocumentStore;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db);
});

function writeMany(count: number): void {
  const ops = Array.from({ length: count }, (_, index): WriteOp => ({
    type: 'put',
    kind: 'recipe',
    id: `r${String(index)}`,
    expectedVersion: null,
    data: { secret: 'inhalt' },
  }));
  store.write({ command: 'test.many', by: 'crew', at: AT }, ops);
}

describe('changesSince', () => {
  it('returns nothing and 0 for an empty store', () => {
    expect(changesSince(store, 0)).toEqual({ lastSeq: 0, changes: [] });
  });

  it('lists the changes after since, without contents', () => {
    writeMany(3);
    const result = changesSince(store, 1);
    expect(result.lastSeq).toBe(3);
    expect(result.changes).toEqual([
      { seq: 2, tx: 1, kind: 'recipe', id: 'r1', command: 'test.many', at: AT, by: 'crew' },
      { seq: 3, tx: 1, kind: 'recipe', id: 'r2', command: 'test.many', at: AT, by: 'crew' },
    ]);
    expect(changesSince(store, 3)).toEqual({ lastSeq: 3, changes: [] });
  });

  it('returns at most 500 and lastSeq of the last one returned', () => {
    writeMany(MAX_CHANGES + 20);
    const first = changesSince(store, 0);
    expect(first.changes).toHaveLength(500);
    expect(first.lastSeq).toBe(500);
    const rest = changesSince(store, first.lastSeq);
    expect(rest.changes).toHaveLength(20);
    expect(rest.lastSeq).toBe(520);
  });
});

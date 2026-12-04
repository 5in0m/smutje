// Tests versions, conflicts, the change log and the encryption of personal documents (ADR-003, ADR-007).
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocumentKind, DocumentStore, WriteMeta, WriteOp } from '../../domain/ports.ts';
import { createDataCipher, DataKeyError } from '../crypto/data-cipher.ts';
import { migrate, openDatabase } from './database.ts';
import { createDocumentStore } from './document-store.ts';
import { migrations } from './migrations.ts';

const meta: WriteMeta = { command: 'test', by: 'test', at: '2026-11-19T10:00:00.000Z' };
const cipher = createDataCipher(new Uint8Array(32).fill(7));

let db: DatabaseSync;
let store: DocumentStore;

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher });
});

const put = (
  id: string,
  expectedVersion: number | null,
  data: unknown = { n: id },
  kind: DocumentKind = 'recipe',
): WriteOp => ({
  type: 'put',
  kind,
  id,
  expectedVersion,
  data,
});
const del = (id: string, expectedVersion: number): WriteOp => ({
  type: 'delete',
  kind: 'recipe',
  id,
  expectedVersion,
});

function versionsInChanges(id: string): number[] {
  return db
    .prepare('SELECT version FROM changes WHERE id = ? ORDER BY seq')
    .all(id)
    .map((row) => Number(row['version']));
}

describe('versions and conflicts', () => {
  it('creates a document with version 1, tx 1 and one log row', () => {
    const result = store.write(meta, [put('a', null)]);
    expect(result).toMatchObject({ ok: true, tx: 1 });
    expect(store.get('recipe', 'a')).toMatchObject({
      version: 1,
      updatedAt: meta.at,
      updatedBy: 'test',
      data: { n: 'a' },
    });
    expect(store.lastSeq()).toBe(1);
  });

  it('reports a conflict when creating an existing document', () => {
    store.write(meta, [put('a', null)]);
    expect(store.write(meta, [put('a', null)])).toEqual({
      ok: false,
      conflicts: [{ kind: 'recipe', id: 'a', expectedVersion: null, actualVersion: 1 }],
    });
    expect(store.lastSeq()).toBe(1);
  });

  it('updates with the right version and conflicts with an old one', () => {
    store.write(meta, [put('a', null)]);
    const result = store.write(meta, [put('a', 1, { n: 'neu' })]);
    expect(result.ok && result.documents[0]).toMatchObject({ version: 2, data: { n: 'neu' } });
    expect(store.write(meta, [put('a', 1)])).toMatchObject({
      ok: false,
      conflicts: [{ expectedVersion: 1, actualVersion: 2 }],
    });
  });

  it('reports actualVersion null for a missing document', () => {
    expect(store.write(meta, [put('a', 3), del('b', 1)])).toMatchObject({
      ok: false,
      conflicts: [{ actualVersion: null }, { actualVersion: null }],
    });
  });

  it('deletes with the right version and never reuses a version number', () => {
    store.write(meta, [put('a', null)]);
    store.write(meta, [put('a', 1)]);
    const result = store.write(meta, [del('a', 2)]);
    expect(result).toMatchObject({ ok: true, documents: [null] });
    expect(store.get('recipe', 'a')).toBeUndefined();
    const lastChange = store.changesSince(0, 10).at(-1);
    expect(lastChange?.after).toBeNull();
    expect(lastChange?.before?.version).toBe(2);
    expect(versionsInChanges('a')).toEqual([1, 2, 3]);
    const again = store.write(meta, [put('a', null)]);
    expect(again.ok && again.documents[0]?.version).toBe(4);
  });

  it('writes nothing when one of several operations conflicts', () => {
    store.write(meta, [put('b', null), put('c', null)]);
    const before = store.lastSeq();
    const result = store.write(meta, [put('a', null), put('b', 5), del('c', 9)]);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.conflicts).toHaveLength(2);
    expect(store.get('recipe', 'a')).toBeUndefined();
    expect(store.lastSeq()).toBe(before);
  });
});

describe('change log', () => {
  it('gives all rows of one call the same tx', () => {
    store.write(meta, [put('x', null)]);
    const result = store.write(meta, [put('a', null), put('b', null)]);
    expect(result.ok && result.tx).toBe(2);
    const changes = store.changesOfTx(2);
    expect(changes.map((c) => [c.id, c.tx])).toEqual([
      ['a', 2],
      ['b', 2],
    ]);
  });

  it('reads changes since a sequence number with a limit', () => {
    store.write(meta, [put('a', null), put('b', null), put('c', null)]);
    expect(store.changesSince(0, 2).map((c) => c.seq)).toEqual([1, 2]);
    expect(store.changesSince(2, 10).map((c) => c.seq)).toEqual([3]);
    expect(() => store.changesSince(0, 0)).toThrow(RangeError);
    expect(() => store.changesSince(0, 1001)).toThrow(RangeError);
  });

  it('is 0 without entries', () => {
    expect(store.lastSeq()).toBe(0);
  });

  it('reads before and after as stored documents', () => {
    store.write(meta, [put('a', null, { n: 1 })]);
    store.write({ ...meta, command: 'edit', by: 'ich' }, [put('a', 1, { n: 2 })]);
    const change = store.changesOfTx(2)[0];
    expect(change).toMatchObject({ command: 'edit', by: 'ich', kind: 'recipe', id: 'a' });
    expect(change?.before).toMatchObject({ version: 1, data: { n: 1 } });
    expect(change?.after).toMatchObject({ version: 2, data: { n: 2 }, updatedBy: 'ich' });
  });

  it('lists documents sorted by id', () => {
    store.write(meta, [put('c', null), put('a', null), put('b', null)]);
    expect(store.list('recipe').map((d) => d.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('write limits', () => {
  it('refuses 0 operations, 5001 operations and a repeated document', () => {
    expect(() => store.write(meta, [])).toThrow(RangeError);
    const many = (n: number): WriteOp[] =>
      Array.from({ length: n }, (_, i) => put(`id-${String(i)}`, null));
    expect(() => store.write(meta, many(5001))).toThrow(RangeError);
    expect(() => store.write(meta, [put('a', null), put('a', null)])).toThrow(RangeError);
  });

  it('accepts 5000 operations', () => {
    const ops = Array.from({ length: 5000 }, (_, i) => put(`id-${String(i)}`, null));
    expect(store.write(meta, ops).ok).toBe(true);
    expect(store.list('recipe')).toHaveLength(5000);
  });
});

describe('encryption', () => {
  const person = { name: 'Erfundene Person', intolerances: ['erdnuss'] };

  it('reads personal documents back but stores them only encrypted', () => {
    store.write(meta, [put('p1', null, person, 'person')]);
    store.write(meta, [put('p1', 1, person, 'person')]);
    expect(store.get('person', 'p1')?.data).toEqual(person);
    expect(store.list('person')[0]?.data).toEqual(person);
    const cells = [
      ...db
        .prepare('SELECT data FROM documents')
        .all()
        .map((r) => String(r['data'])),
      ...db
        .prepare('SELECT before, after FROM changes')
        .all()
        .flatMap((r) => [r['before'], r['after']])
        .filter((v) => v !== null)
        .map(String),
    ];
    expect(cells.length).toBeGreaterThan(2);
    for (const cell of cells) {
      expect(cell).not.toContain('Erfundene Person');
      expect(cell).not.toContain('erdnuss');
      expect(cell.startsWith('enc1.')).toBe(true);
    }
    const changes = store.changesOfTx(2);
    expect(changes[0]?.before?.data).toEqual(person);
  });

  it('keeps recipes as plain JSON', () => {
    store.write(meta, [put('r1', null, { title: 'Linsensuppe' })]);
    expect(db.prepare('SELECT data FROM documents').get()?.['data']).toBe(
      '{"title":"Linsensuppe"}',
    );
  });

  it('needs a key for personal documents but not for recipes', () => {
    const keyless = createDocumentStore(db);
    expect(() => keyless.write(meta, [put('p1', null, person, 'person')])).toThrow(
      'A data key is required for person.',
    );
    expect(() => keyless.list('person')).toThrow('A data key is required for person.');
    expect(keyless.write(meta, [put('r1', null)]).ok).toBe(true);
  });

  it('refuses a value copied to another id as corrupt', () => {
    store.write(meta, [
      put('p1', null, person, 'person'),
      put('p2', null, { name: 'Zweite' }, 'person'),
    ]);
    db.prepare(
      "UPDATE documents SET data = (SELECT data FROM documents WHERE id = 'p1') WHERE id = 'p2'",
    ).run();
    expect(() => store.get('person', 'p2')).toThrow(DataKeyError);
    try {
      store.get('person', 'p2');
    } catch (error) {
      expect(error).toMatchObject({ code: 'corrupt' });
    }
  });

  it('rolls back everything when a write fails halfway', () => {
    store.write(meta, [put('p1', null, person, 'person')]);
    db.prepare("UPDATE documents SET data = 'kaputt' WHERE id = 'p1'").run();
    expect(() => store.write(meta, [put('a', null), put('p1', 1, person, 'person')])).toThrow(
      DataKeyError,
    );
    expect(store.get('recipe', 'a')).toBeUndefined();
    expect(db.isTransaction).toBe(false);
  });
});

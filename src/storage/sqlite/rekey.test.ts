// Tests re-encrypting all personal data with a new key in one transaction, including a failure halfway (ADR-007, ADR-033).
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DataCipher, DocumentStore } from '../../domain/ports.ts';
import { createDataCipher, DataKeyError } from '../crypto/data-cipher.ts';
import { migrate, openDatabase } from './database.ts';
import { createDocumentStore } from './document-store.ts';
import { checkDataKey } from './key-check.ts';
import { migrations } from './migrations.ts';
import { rekeyDatabase } from './rekey.ts';

const PERSON = '00000000-0000-4000-8000-000000000001';
const RECIPE = '00000000-0000-4000-8000-000000000002';
const oldCipher = createDataCipher(new Uint8Array(32).fill(1));
const newCipher = createDataCipher(new Uint8Array(32).fill(2));

let db: DatabaseSync;
let store: DocumentStore;

function meta(command: string) {
  return { at: '2026-11-22T10:00:00.000Z', by: 'test', command };
}

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  expect(checkDataKey(db, oldCipher)).toBe('stored');
  store = createDocumentStore(db, { cipher: oldCipher });
  store.write(meta('person.create'), [
    { type: 'put', kind: 'person', id: PERSON, expectedVersion: null, data: { name: 'Erna' } },
  ]);
  store.write(meta('person.rename'), [
    { type: 'put', kind: 'person', id: PERSON, expectedVersion: 1, data: { name: 'Erna B.' } },
  ]);
  store.write(meta('recipe.create'), [
    { type: 'put', kind: 'recipe', id: RECIPE, expectedVersion: null, data: { title: 'Suppe' } },
  ]);
});

function snapshot(): unknown[] {
  return [
    db.prepare('SELECT * FROM documents ORDER BY kind, id').all(),
    db.prepare('SELECT * FROM changes ORDER BY seq').all(),
    db.prepare('SELECT * FROM meta ORDER BY key').all(),
  ];
}

/** Behaves like `inner`, but throws on the n-th call of encrypt. */
function failingAt(inner: DataCipher, n: number): DataCipher {
  let calls = 0;
  return {
    keyId: inner.keyId,
    decrypt: (value, context) => inner.decrypt(value, context),
    encrypt(value, context) {
      calls += 1;
      if (calls === n) throw new Error('disk full');
      return inner.encrypt(value, context);
    },
  };
}

describe('rekeyDatabase', () => {
  it('re-encrypts documents and change entries and leaves plain kinds alone', () => {
    const recipeBefore = db.prepare("SELECT data FROM documents WHERE kind = 'recipe'").get()?.[
      'data'
    ];
    expect(rekeyDatabase(db, oldCipher, newCipher)).toEqual({ documents: 1, changes: 2 });

    const fresh = createDocumentStore(db, { cipher: newCipher });
    expect(fresh.get('person', PERSON)?.data).toEqual({ name: 'Erna B.' });
    const history = fresh.changesSince(0, 10).filter((change) => change.kind === 'person');
    expect(history.map((change) => change.after?.data)).toEqual([
      { name: 'Erna' },
      { name: 'Erna B.' },
    ]);
    expect(history[1]?.before?.data).toEqual({ name: 'Erna' });

    const stale = createDocumentStore(db, { cipher: oldCipher });
    expect(() => stale.get('person', PERSON)).toThrow(DataKeyError);
    try {
      stale.get('person', PERSON);
    } catch (error) {
      expect((error as DataKeyError).code).toBe('wrong-key');
    }
    expect(db.prepare("SELECT data FROM documents WHERE kind = 'recipe'").get()?.['data']).toBe(
      recipeBefore,
    );
    expect(checkDataKey(db, newCipher)).toBe('ok');
    expect(checkDataKey(db, oldCipher)).toBe('mismatch');
  });

  it('leaves everything with the old key when encrypting fails halfway', () => {
    const before = snapshot();
    expect(() => rekeyDatabase(db, oldCipher, failingAt(newCipher, 2))).toThrow('disk full');
    expect(db.isTransaction).toBe(false);
    expect(snapshot()).toEqual(before);
    expect(store.get('person', PERSON)?.data).toEqual({ name: 'Erna B.' });
    expect(checkDataKey(db, oldCipher)).toBe('ok');
  });

  it('leaves everything with the old key when the key check fails as the last step', () => {
    const before = snapshot();
    // 1 document + 2 changes with `after` + 1 with `before` = 4 values, then the key check.
    expect(() => rekeyDatabase(db, oldCipher, failingAt(newCipher, 5))).toThrow('disk full');
    expect(snapshot()).toEqual(before);
    expect(checkDataKey(db, oldCipher)).toBe('ok');
  });

  it('stops on a personal value that is not encrypted', () => {
    db.prepare("UPDATE documents SET data = '{}' WHERE kind = 'person'").run();
    const before = snapshot();
    expect(() => rekeyDatabase(db, oldCipher, newCipher)).toThrow(`not-encrypted person/${PERSON}`);
    expect(snapshot()).toEqual(before);
  });

  it('refuses a wrong old key without changing anything', () => {
    const before = snapshot();
    expect(() => rekeyDatabase(db, newCipher, oldCipher)).toThrow(DataKeyError);
    expect(snapshot()).toEqual(before);
  });
});

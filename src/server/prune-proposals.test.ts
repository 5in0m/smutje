// Tests that the daily run deletes only plan proposals older than 14 days (P9, ADR-019).
import { describe, expect, it } from 'vitest';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { pruneProposals } from './prune-proposals.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('pruneProposals', () => {
  it('deletes proposals older than 14 days and nothing else', () => {
    const db = openDatabase(':memory:');
    migrate(db, migrations);
    const store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(2)) });
    const put = (n: number, kind: 'plan-proposal' | 'person', at: string) =>
      store.write({ command: 'test', by: 'crew', at }, [
        { type: 'put', kind, id: id(n), expectedVersion: null, data: { n } },
      ]);
    put(1, 'plan-proposal', '2026-11-01T10:00:00.000Z');
    put(2, 'plan-proposal', '2026-11-20T10:00:00.000Z');
    put(3, 'person', '2026-11-01T10:00:00.000Z');
    expect(pruneProposals(db, Date.parse('2026-11-21T10:00:00.000Z'))).toBe(1);
    expect(store.list('plan-proposal').map((doc) => doc.id)).toEqual([id(2)]);
    expect(store.list('person')).toHaveLength(1);
  });
});

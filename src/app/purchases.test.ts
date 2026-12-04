// Tests the purchases of a range on an encrypted in-memory store: range, order, limit, truncated (ADR-035).
import { beforeEach, describe, expect, it } from 'vitest';
import { purchasesResponse } from '../domain/contract/stats.ts';
import type { Purchase } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { listPurchases } from './purchases.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const purchase = (n: number, date: string): Purchase => ({
  id: id(n),
  date,
  name: 'Spaghetti',
  amount: 1,
  origin: 'shopping',
});

let store: DocumentStore;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  const docs = [
    purchase(1, '2026-11-01'),
    purchase(2, '2026-11-20'),
    purchase(3, '2026-10-21'),
    purchase(4, '2026-11-10'),
  ];
  store.write({ command: 'test.seed', by: id(999), at: '2026-11-20T10:00:00.000Z' }, [
    ...docs.map((data) => ({
      type: 'put' as const,
      kind: 'purchase' as const,
      id: data.id,
      expectedVersion: null,
      data,
    })),
    {
      type: 'put',
      kind: 'purchase',
      id: id(5),
      expectedVersion: null,
      data: { id: id(5), date: 'kaputt' },
    },
  ]);
});

describe('listPurchases', () => {
  it('returns the valid purchases of the range, newest first', () => {
    const answer = listPurchases(store, { from: '2026-10-22', to: '2026-11-20' });
    expect(purchasesResponse.parse(answer)).toEqual(answer);
    expect(answer.purchases.map((p) => p.date)).toEqual(['2026-11-20', '2026-11-10', '2026-11-01']);
    expect(answer.truncated).toBe(false);
  });

  it('keeps the newest up to the limit and marks the rest as truncated', () => {
    const answer = listPurchases(store, { from: '0000-01-01', to: '2026-11-20' }, 2);
    expect(answer.purchases.map((p) => p.id)).toEqual([id(2), id(4)]);
    expect(answer.truncated).toBe(true);
    expect(listPurchases(store, { from: '0000-01-01', to: '2026-11-20' }, 4).truncated).toBe(false);
  });
});

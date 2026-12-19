// Tests the write operations for the stores that carry a food or product: only changed stores, current version, invalid documents skipped (L3, ADR-076).
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { buyHereOps, withoutInStores } from './store-cleanup.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const meta = { command: 'test.seed', by: ID(900), at: '2026-12-19T10:00:00.000Z' };
const shop = (n: number, extra: object = {}) => ({
  id: ID(n),
  name: `Laden ${String(n)}`,
  aisleOrder: [],
  foodIds: [],
  ...extra,
});

let documents: DocumentStore;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  documents = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  documents.write(meta, [
    {
      type: 'put',
      kind: 'store',
      id: ID(1),
      expectedVersion: null,
      data: shop(1, { foodIds: ['apfel'] }),
    },
    { type: 'put', kind: 'store', id: ID(2), expectedVersion: null, data: shop(2) },
    { type: 'put', kind: 'store', id: ID(3), expectedVersion: null, data: { kaputt: true } },
  ]);
  // a second version of store 1, so that the current version is not 1
  documents.write(meta, [
    {
      type: 'put',
      kind: 'store',
      id: ID(1),
      expectedVersion: 1,
      data: shop(1, { foodIds: ['apfel'], productIds: [ID(50)] }),
    },
  ]);
});

describe('buyHereOps', () => {
  it('writes only the stores that change, with their current version', () => {
    const ops = buyHereOps(documents, 'product', ID(50), new Set([ID(1), ID(2)]));
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ type: 'put', kind: 'store', id: ID(2), expectedVersion: 1 });
    expect(ops[0]).toMatchObject({ data: { productIds: [ID(50)] } });
  });

  it('takes a product off a store and keeps the others', () => {
    const ops = buyHereOps(documents, 'product', ID(50), new Set());
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
      id: ID(1),
      expectedVersion: 2,
      data: { productIds: [], foodIds: ['apfel'] },
    });
  });

  it('adds and removes a food', () => {
    const add = buyHereOps(documents, 'food', 'apfel', new Set([ID(1), ID(2)]));
    expect(add).toHaveLength(1);
    expect(add[0]).toMatchObject({ id: ID(2), data: { foodIds: ['apfel'] } });
    const remove = buyHereOps(documents, 'food', 'apfel', new Set());
    expect(remove[0]).toMatchObject({ id: ID(1), data: { foodIds: [] } });
  });

  it('skips an invalid store document', () => {
    const ops = buyHereOps(documents, 'food', 'apfel', new Set([ID(3)]));
    expect(ops.map((op) => op.type === 'put' && op.id)).toEqual([ID(1)]);
  });
});

describe('withoutInStores', () => {
  it('is empty when no store carries the id', () => {
    expect(withoutInStores(documents, 'food', 'birne')).toEqual([]);
  });
});

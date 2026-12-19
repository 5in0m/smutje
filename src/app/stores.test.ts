// Tests the store use cases on an in-memory store: create, update, delete, findings, limit, undo, encryption, snapshot (ADR-007, ADR-014).
import { beforeEach, describe, expect, it } from 'vitest';
import { shoppingSnapshotResponse } from '../domain/contract/shopping.ts';
import { MAX_STORES, type Food } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { seedFoods } from './foods.ts';
import { shoppingSnapshot } from './snapshot.ts';
import { createProduct } from './products.ts';
import {
  createStore,
  deleteStore,
  getStore,
  listStores,
  setBuyHere,
  updateStore,
} from './stores.ts';
import { undoTx } from './undo.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CREW = ID(900);
const food = (id: string, name: string, aisle: Food['aisle']): Food => ({
  id,
  name,
  synonyms: [],
  aisle,
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
});
const market = { name: 'Wochenmarkt', aisleOrder: ['gemuese', 'obst'], foodIds: ['apfel'] };

let db: ReturnType<typeof openDatabase>;
let store: DocumentStore;
let ctx: CommandContext;
let n: number;

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  n = 0;
  ctx = { by: CREW, now: '2026-11-23T10:00:00.000Z', newId: () => ID((n += 1)) };
  seedFoods(store, ctx, [food('apfel', 'Apfel', 'obst'), food('moehre', 'Möhre', 'gemuese')]);
});

describe('createStore', () => {
  it('creates version 1 and ignores a sent id', () => {
    expect(createStore(store, ctx, { ...market, id: ID(77) })).toMatchObject({
      ok: true,
      value: { id: ID(1), version: 1 },
    });
    expect(getStore(store, ID(1))).toEqual({ store: { ...market, id: ID(1) }, version: 1 });
  });

  it('takes a store with only a name', () => {
    createStore(store, ctx, { name: 'Bioladen' });
    expect(getStore(store, ID(1))?.store).toEqual({
      id: ID(1),
      name: 'Bioladen',
      aisleOrder: [],
      foodIds: [],
    });
  });

  it('names an unknown food, a doubled aisle and an empty name', () => {
    expect(createStore(store, ctx, { ...market, foodIds: ['apfel', 'gibtsnicht'] })).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'foodIds.1', code: 'unknown-food' }],
    });
    expect(createStore(store, ctx, { ...market, aisleOrder: ['obst', 'obst'] })).toMatchObject({
      ok: false,
      findings: [{ path: 'aisleOrder', code: 'duplicate-aisle' }],
    });
    expect(createStore(store, ctx, { ...market, name: '' })).toMatchObject({ ok: false });
    expect(listStores(store).stores).toEqual([]);
  });

  it(`refuses a store beyond ${String(MAX_STORES)}`, () => {
    for (let i = 0; i < MAX_STORES; i += 1) {
      expect(createStore(store, ctx, { name: `Laden ${String(i)}` }).ok).toBe(true);
    }
    expect(createStore(store, ctx, { name: 'Einer zu viel' })).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: '', code: 'too-many-stores' }],
    });
  });

  it('stores the store encrypted', () => {
    createStore(store, ctx, market);
    const row = db.prepare("SELECT data FROM documents WHERE kind = 'store'").get() as {
      data: string;
    };
    expect(row.data).not.toContain('Wochenmarkt');
  });
});

describe('listStores', () => {
  it('sorts by name (de) and counts invalid documents', () => {
    createStore(store, ctx, { name: 'Wochenmarkt' });
    createStore(store, ctx, { name: 'Ältere Mühle' });
    store.write({ command: 'test', by: CREW, at: ctx.now }, [
      { type: 'put', kind: 'store', id: ID(50), expectedVersion: null, data: { name: 1 } },
    ]);
    const { stores, invalid } = listStores(store);
    expect(stores.map((entry) => entry.store.name)).toEqual(['Ältere Mühle', 'Wochenmarkt']);
    expect(invalid).toBe(1);
  });
});

describe('updateStore and deleteStore', () => {
  it('changes order and foods with the version, answers conflict and not-found', () => {
    createStore(store, ctx, market);
    const next = { name: 'Markt', aisleOrder: ['obst'], foodIds: ['apfel', 'moehre'] };
    expect(updateStore(store, ctx, ID(1), 1, next)).toMatchObject({
      ok: true,
      value: { version: 2 },
    });
    expect(getStore(store, ID(1))?.store).toEqual({ ...next, id: ID(1) });
    expect(updateStore(store, ctx, ID(1), 1, next)).toMatchObject({
      ok: false,
      reason: 'conflict',
      actualVersion: 2,
    });
    expect(updateStore(store, ctx, ID(9), 1, next)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('deletes with the version, and undo brings it back', () => {
    createStore(store, ctx, market);
    expect(deleteStore(store, ctx, ID(1), 2)).toMatchObject({ ok: false, reason: 'conflict' });
    const deleted = deleteStore(store, ctx, ID(1), 1);
    if (!deleted.ok) throw new Error(deleted.reason);
    expect(getStore(store, ID(1))).toBeUndefined();
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(getStore(store, ID(1))?.store.name).toBe('Wochenmarkt');
    expect(deleteStore(store, ctx, ID(9), 1)).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('shoppingSnapshot', () => {
  it('carries the stores by name', () => {
    createStore(store, ctx, market);
    createStore(store, ctx, { name: 'Bioladen' });
    const snapshot = shoppingSnapshotResponse.parse(shoppingSnapshot(store, [], '2026-11-23'));
    expect(snapshot.stores.map((s) => s.name)).toEqual(['Bioladen', 'Wochenmarkt']);
  });
});

describe('setBuyHere (L3)', () => {
  const productOf = (): string => {
    const created = createProduct(store, ctx, { name: 'Spaghetti', foodId: 'apfel' });
    if (!created.ok) throw new Error('product failed');
    return created.value.id;
  };
  const twoStores = (): [string, string] => {
    const a = createStore(store, ctx, { name: 'Aldi' });
    const b = createStore(store, ctx, { name: 'Lidl' });
    if (!a.ok || !b.ok) throw new Error('store failed');
    return [a.value.id, b.value.id];
  };
  const carriers = (productId: string): string[] =>
    listStores(store)
      .stores.filter((entry) => (entry.store.productIds ?? []).includes(productId))
      .map((entry) => entry.store.id);

  it('sets a product in two stores with one transaction', () => {
    const product = productOf();
    const [a, b] = twoStores();
    const result = setBuyHere(store, ctx, {
      target: { kind: 'product', id: product },
      storeIds: [a, b],
    });
    expect(result).toMatchObject({ ok: true, value: { changed: 2 } });
    expect(carriers(product).sort()).toEqual([a, b].sort());
  });

  it('takes it off the stores that are not named any more', () => {
    const product = productOf();
    const [a, b] = twoStores();
    setBuyHere(store, ctx, { target: { kind: 'product', id: product }, storeIds: [a, b] });
    const result = setBuyHere(store, ctx, {
      target: { kind: 'product', id: product },
      storeIds: [a],
    });
    expect(result).toMatchObject({ ok: true, value: { changed: 1 } });
    expect(carriers(product)).toEqual([a]);
  });

  it('does nothing for the same choice again', () => {
    const product = productOf();
    const [a] = twoStores();
    setBuyHere(store, ctx, { target: { kind: 'product', id: product }, storeIds: [a] });
    const before = store.changesSince(0, 1000).length;
    expect(
      setBuyHere(store, ctx, { target: { kind: 'product', id: product }, storeIds: [a] }),
    ).toEqual({ ok: true, value: { changed: 0, tx: null } });
    expect(store.changesSince(0, 1000).length).toBe(before);
  });

  it('names an unknown product, food or store', () => {
    const [a] = twoStores();
    expect(
      setBuyHere(store, ctx, { target: { kind: 'product', id: ID(99) }, storeIds: [a] }),
    ).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'target.id', code: 'unknown-product' }],
    });
    expect(
      setBuyHere(store, ctx, { target: { kind: 'food', id: 'nix' }, storeIds: [] }),
    ).toMatchObject({ findings: [{ path: 'target.id', code: 'unknown-food' }] });
    expect(
      setBuyHere(store, ctx, { target: { kind: 'food', id: 'apfel' }, storeIds: [ID(99)] }),
    ).toMatchObject({ findings: [{ path: 'storeIds.0', code: 'unknown-store' }] });
  });

  it('is taken back by undo in one go', () => {
    const product = productOf();
    const [a, b] = twoStores();
    const done = setBuyHere(store, ctx, {
      target: { kind: 'product', id: product },
      storeIds: [a, b],
    });
    if (!done.ok || done.value.tx === null) throw new Error('set failed');
    expect(undoTx(store, ctx, done.value.tx).ok).toBe(true);
    expect(carriers(product)).toEqual([]);
  });

  it('lets updateStore refuse an unknown product', () => {
    const [a] = twoStores();
    const result = updateStore(store, ctx, a, 1, { name: 'Aldi', productIds: [ID(99)] });
    expect(result).toMatchObject({
      ok: false,
      findings: [{ path: 'productIds.0', code: 'unknown-product' }],
    });
  });
});

// Tests the pantry use cases on an in-memory store: create, update, delete, findings, undo (ADR-011).
import { beforeEach, describe, expect, it } from 'vitest';
import type { Food } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { seedFoods } from './foods.ts';
import { createProduct } from './products.ts';
import {
  createPantryItem,
  deletePantryItem,
  listPantry,
  mergePantry,
  updatePantryItem,
} from './pantry.ts';
import { undoTx } from './undo.ts';

const NEW_ID = '00000000-0000-4000-8000-000000000001';
const milk: Food = {
  id: 'milch',
  name: 'Milch',
  synonyms: [],
  aisle: 'kuehlregal',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegetarian',
};
const input = { name: 'Milch', foodId: 'milch', locationId: 'kuehlschrank', staple: false };

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  ctx = { by: 'crew', now: '2026-11-20T10:00:00.000Z', newId: () => NEW_ID };
  seedFoods(store, ctx, [milk]);
});

describe('pantry items of a product with fill (ADR-071)', () => {
  const oilInput = { name: 'Olivenöl', locationId: 'kuehlschrank', staple: false };
  const makeOil = (): string => {
    const made = createProduct(store, ctx, {
      name: 'Testöl',
      packUnit: 'flasche',
      pack: { amount: 500, unit: 'ml' },
    });
    if (!made.ok) throw new Error('product');
    return made.value.id;
  };

  it('saves bottles of a product with fill in the fill, on create and on update', () => {
    const productId = makeOil();
    const created = createPantryItem(store, ctx, {
      ...oilInput,
      productId,
      amount: 1,
      unit: 'flasche',
    });
    expect(created.ok).toBe(true);
    expect(listPantry(store).items[0]?.item).toMatchObject({ amount: 500, unit: 'ml' });
    const entry = listPantry(store).items[0];
    if (entry === undefined) throw new Error('entry');
    const updated = updatePantryItem(store, ctx, entry.item.id, entry.version, {
      ...oilInput,
      productId,
      amount: 2,
      unit: 'flasche',
    });
    expect(updated.ok).toBe(true);
    expect(listPantry(store).items[0]?.item).toMatchObject({ amount: 1000, unit: 'ml' });
  });

  it('keeps bottles of an item without product', () => {
    createPantryItem(store, ctx, { ...oilInput, amount: 1, unit: 'flasche' });
    expect(listPantry(store).items[0]?.item).toMatchObject({ amount: 1, unit: 'flasche' });
  });
});

describe('createPantryItem', () => {
  it('creates version 1 with the id from the context; an item without amount is fine', () => {
    const result = createPantryItem(store, ctx, input);
    expect(result).toMatchObject({ ok: true, value: { id: NEW_ID, version: 1 } });
    expect(listPantry(store)).toEqual({
      items: [{ item: { ...input, id: NEW_ID }, version: 1 }],
      invalid: 0,
    });
  });

  it('ignores an id in the input', () => {
    createPantryItem(store, ctx, { ...input, id: '00000000-0000-4000-8000-0000000000ff' });
    expect(listPantry(store).items[0]?.item.id).toBe(NEW_ID);
  });

  it('names the path of an unknown food and of an unknown location', () => {
    expect(
      createPantryItem(store, ctx, { ...input, foodId: 'gibt-es-nicht', locationId: 'keller' }),
    ).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [
        { level: 'error', path: 'foodId', code: 'unknown-food' },
        { level: 'error', path: 'locationId', code: 'unknown-location' },
      ],
    });
    expect(listPantry(store).items).toEqual([]);
  });

  it('refuses input that does not fit the schema', () => {
    const result = createPantryItem(store, ctx, { name: '', locationId: 'kuehlschrank' });
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('updatePantryItem and deletePantryItem', () => {
  it('updates with the right version and reports a conflict with a wrong one', () => {
    createPantryItem(store, ctx, input);
    const changed = { ...input, bestBefore: '2026-11-23' };
    expect(updatePantryItem(store, ctx, NEW_ID, 1, changed)).toMatchObject({
      ok: true,
      value: { version: 2 },
    });
    expect(updatePantryItem(store, ctx, NEW_ID, 1, changed)).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 2,
    });
  });

  it('answers not-found for an unknown id', () => {
    expect(updatePantryItem(store, ctx, NEW_ID, 1, input)).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(deletePantryItem(store, ctx, NEW_ID, 1)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('deletes, and undo brings the item back', () => {
    createPantryItem(store, ctx, input);
    const deleted = deletePantryItem(store, ctx, NEW_ID, 1);
    expect(deleted.ok).toBe(true);
    expect(listPantry(store).items).toEqual([]);
    if (!deleted.ok) return;
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(listPantry(store).items.map((entry) => entry.item.name)).toEqual(['Milch']);
  });

  it('lists by name (de), then id, and counts invalid documents', () => {
    let n = 0;
    const next = { ...ctx, newId: () => `00000000-0000-4000-8000-00000000001${String((n += 1))}` };
    createPantryItem(store, next, { ...input, name: 'Zucker', foodId: undefined });
    createPantryItem(store, next, { ...input, name: 'Äpfel', foodId: undefined });
    store.write({ command: 'test', by: 'crew', at: ctx.now }, [
      { type: 'put', kind: 'pantry-item', id: 'kaputt', expectedVersion: null, data: { x: 1 } },
    ]);
    const { items, invalid } = listPantry(store);
    expect(items.map((entry) => entry.item.name)).toEqual(['Äpfel', 'Zucker']);
    expect(invalid).toBe(1);
  });
});

describe('mergePantry', () => {
  const liter = { ...input, amount: 1, unit: 'l' };

  function three(): void {
    let n = 0;
    const next = { ...ctx, newId: () => `00000000-0000-4000-8000-00000000002${String((n += 1))}` };
    createPantryItem(store, next, { ...liter, bestBefore: '2026-12-10' });
    createPantryItem(store, next, { ...liter, bestBefore: '2026-12-05' });
    createPantryItem(store, next, liter);
  }

  it('writes one entry with the sum and deletes two; undo brings three back', () => {
    three();
    const merged = mergePantry(store, ctx, 'kuehlschrank');
    expect(merged).toMatchObject({ ok: true, value: { merged: 2 } });
    expect(listPantry(store).items.map((entry) => entry.item)).toEqual([
      {
        ...liter,
        id: '00000000-0000-4000-8000-000000000021',
        bestBefore: '2026-12-05',
        amount: 3,
      },
    ]);
    if (!merged.ok) return;
    expect(undoTx(store, ctx, merged.value.tx).ok).toBe(true);
    expect(listPantry(store).items).toHaveLength(3);
  });

  it('has nothing to do for a location without equal entries', () => {
    three();
    expect(mergePantry(store, ctx, 'keller')).toEqual({ ok: false, reason: 'nothing' });
  });
});

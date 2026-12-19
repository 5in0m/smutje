// Tests the product use cases on an in-memory store: create, update, set price, add a barcode, delete, findings, undo
// (ADR-012).
import { beforeEach, describe, expect, it } from 'vitest';
import type { Food } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { deleteFood, createFood, seedFoods } from './foods.ts';
import { createPantryItem, listPantry, updatePantryItem } from './pantry.ts';
import {
  addProductEan,
  createProduct,
  deleteProduct,
  getProduct,
  listProducts,
  setProductPrice,
  updateProduct,
} from './products.ts';
import { pantrySnapshot } from './snapshot.ts';
import { createStore, getStore, updateStore } from './stores.ts';
import { undoTx } from './undo.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CREW = ID(900);
const noodlesFood: Food = {
  id: 'nudeln',
  name: 'Nudeln',
  synonyms: [],
  aisle: 'trockenware',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
};
const input = {
  name: 'Spaghetti',
  foodId: 'nudeln',
  eans: ['4001234567890'],
  pack: { amount: 500, unit: 'g' },
};

let store: DocumentStore;
let ctx: CommandContext;
let n: number;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  n = 0;
  ctx = { by: CREW, now: '2026-11-12T10:00:00.000Z', newId: () => ID((n += 1)) };
  seedFoods(store, ctx, [noodlesFood]);
});

describe('createProduct', () => {
  it('creates version 1, ignores sent id and prices, and starts the history with cents', () => {
    const result = createProduct(
      store,
      ctx,
      { ...input, id: ID(77), prices: [{ at: ctx.now, by: CREW, cents: 5 }] },
      199,
    );
    expect(result).toMatchObject({ ok: true, value: { id: ID(1), version: 1 } });
    expect(getProduct(store, ID(1))).toEqual({
      product: { ...input, id: ID(1), prices: [{ at: ctx.now, by: CREW, cents: 199 }] },
      version: 1,
    });
  });

  it('takes a product without barcodes and without price', () => {
    expect(createProduct(store, ctx, { name: 'Brot' })).toMatchObject({ ok: true });
    expect(getProduct(store, ID(1))?.product).toEqual({
      id: ID(1),
      name: 'Brot',
      eans: [],
      prices: [],
    });
  });

  it('names an unknown food and a barcode of another product', () => {
    createProduct(store, ctx, input);
    expect(
      createProduct(store, ctx, {
        name: 'Penne',
        foodId: 'gibt-es-nicht',
        eans: ['12345678', '4001234567890'],
      }),
    ).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [
        { level: 'error', path: 'foodId', code: 'unknown-food' },
        { level: 'error', path: 'eans.1', code: 'ean-taken', params: { name: 'Spaghetti' } },
      ],
    });
  });
});

describe('updateProduct and setProductPrice', () => {
  it('changes the fields but never the prices; its own barcode is no clash', () => {
    createProduct(store, ctx, input, 199);
    const result = updateProduct(store, ctx, ID(1), 1, {
      ...input,
      name: 'Spaghetti Nr. 5',
      prices: [],
    });
    expect(result).toMatchObject({ ok: true, value: { version: 2 } });
    expect(getProduct(store, ID(1))?.product).toMatchObject({
      name: 'Spaghetti Nr. 5',
      prices: [{ cents: 199 }],
    });
    expect(updateProduct(store, ctx, ID(1), 1, input)).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 2,
    });
  });

  it('set-price appends time, account and cents and changes nothing else', () => {
    createProduct(store, ctx, input, 199);
    const before = getProduct(store, ID(1))?.product;
    const later = { ...ctx, now: '2026-11-13T09:00:00.000Z' };
    expect(setProductPrice(store, later, ID(1), 1, 229)).toMatchObject({
      ok: true,
      value: { version: 2 },
    });
    expect(getProduct(store, ID(1))?.product).toEqual({
      ...before,
      prices: [
        { at: ctx.now, by: CREW, cents: 199 },
        { at: later.now, by: CREW, cents: 229 },
      ],
    });
  });

  it('set-price with the same price writes nothing; a wrong version is still a conflict', () => {
    createProduct(store, ctx, input, 199);
    expect(setProductPrice(store, ctx, ID(1), 1, 199)).toEqual({
      ok: true,
      value: { id: ID(1), version: 1, tx: null },
    });
    expect(setProductPrice(store, ctx, ID(1), 2, 199)).toMatchObject({ reason: 'conflict' });
    expect(setProductPrice(store, ctx, ID(1), 2, 229)).toMatchObject({ reason: 'conflict' });
    expect(setProductPrice(store, ctx, ID(9), 1, 229)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('undo of set-price brings the old history back', () => {
    createProduct(store, ctx, input, 199);
    const set = setProductPrice(store, ctx, ID(1), 1, 229);
    if (!set.ok || set.value.tx === null) throw new Error('set-price failed');
    expect(undoTx(store, ctx, set.value.tx).ok).toBe(true);
    expect(getProduct(store, ID(1))?.product.prices.map((p) => p.cents)).toEqual([199]);
  });
});

describe('updateProduct restates counted stock (ADR-048)', () => {
  const wine = { name: 'Testwein', packUnit: 'flasche' };
  const bottles = (amount: number) => ({
    name: 'Testwein',
    productId: ID(1),
    amount,
    unit: 'flasche',
    locationId: 'vorratsschrank',
    staple: false,
  });
  const itemOf = (id: string) => listPantry(store).items.find((e) => e.item.id === id)?.item;
  const amounts = () => [ID(2), ID(3)].map(itemOf);

  beforeEach(() => {
    createProduct(store, ctx, wine);
    createPantryItem(store, ctx, bottles(2));
    createPantryItem(store, ctx, bottles(1));
  });

  it('writes the product and both items in one tx, and undo brings all back', () => {
    const result = updateProduct(store, ctx, ID(1), 1, {
      ...wine,
      pack: { amount: 750, unit: 'ml' },
    });
    if (!result.ok) throw new Error('update failed');
    expect(amounts().map((item) => [item?.amount, item?.unit])).toEqual([
      [1500, 'ml'],
      [750, 'ml'],
    ]);
    expect(store.changesOfTx(result.value.tx).map((c) => c.kind)).toEqual([
      'product',
      'pantry-item',
      'pantry-item',
    ]);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(getProduct(store, ID(1))?.product.pack).toBeUndefined();
    expect(amounts().map((item) => [item?.amount, item?.unit])).toEqual([
      [2, 'flasche'],
      [1, 'flasche'],
    ]);
  });

  it('writes nothing when an item changed in between', () => {
    const racing: DocumentStore = {
      ...store,
      write: (meta, ops) => {
        updatePantryItem(store, ctx, ID(3), 1, bottles(4));
        return store.write(meta, ops);
      },
    };
    expect(
      updateProduct(racing, ctx, ID(1), 1, { ...wine, pack: { amount: 750, unit: 'ml' } }),
    ).toMatchObject({ ok: false, reason: 'conflict' });
    expect(getProduct(store, ID(1))).toMatchObject({ version: 1 });
    expect(itemOf(ID(2))).toMatchObject({ amount: 2, unit: 'flasche' });
  });
});

/** A valid EAN-13 from 12 digits: check digit with weights 1 and 3 from the left. */
function ean13(base: string): string {
  let sum = 0;
  for (let i = 0; i < base.length; i += 1) sum += Number(base.charAt(i)) * (i % 2 === 0 ? 1 : 3);
  return `${base}${String((10 - (sum % 10)) % 10)}`;
}

describe('addProductEan', () => {
  const valid = { ...input, eans: ['4001234567891'] };
  it('appends the code in normal form, and undo takes it away again', () => {
    createProduct(store, ctx, valid);
    const added = addProductEan(store, ctx, ID(1), 1, ' 4006381333931 ');
    expect(added).toMatchObject({ ok: true, value: { id: ID(1), version: 2 } });
    expect(getProduct(store, ID(1))?.product.eans).toEqual(['4001234567891', '4006381333931']);
    const second = addProductEan(store, ctx, ID(1), 2, '96385074');
    if (!second.ok || second.value.tx === null) throw new Error('add-ean failed');
    expect(undoTx(store, ctx, second.value.tx).ok).toBe(true);
    expect(getProduct(store, ID(1))?.product.eans).toEqual(['4001234567891', '4006381333931']);
  });

  it('stores a UPC-A code with a leading 0', () => {
    createProduct(store, ctx, valid);
    expect(addProductEan(store, ctx, ID(1), 1, '036000291452')).toMatchObject({ ok: true });
    expect(getProduct(store, ID(1))?.product.eans.at(-1)).toBe('0036000291452');
  });

  it('writes nothing for a code the product has already', () => {
    createProduct(store, ctx, valid);
    expect(addProductEan(store, ctx, ID(1), 1, '4001234567891')).toEqual({
      ok: true,
      value: { id: ID(1), version: 1, tx: null },
    });
  });

  it('names the other product for a taken code, a bad check digit and a bad format', () => {
    createProduct(store, ctx, valid);
    createProduct(store, ctx, { name: 'Penne' });
    const finding = (code: string, params?: Record<string, string | number>) => ({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'code', code, ...(params ? { params } : {}) }],
    });
    expect(addProductEan(store, ctx, ID(2), 1, '4001234567891')).toEqual(
      finding('ean-taken', { name: 'Spaghetti' }),
    );
    expect(addProductEan(store, ctx, ID(2), 1, '4006381333932')).toEqual(finding('check-digit'));
    expect(addProductEan(store, ctx, ID(2), 1, '12345')).toEqual(finding('ean-format'));
    expect(addProductEan(store, ctx, ID(9), 1, '4006381333931')).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });

  it('refuses the eleventh code with too-many', () => {
    const eans = Array.from({ length: 10 }, (_, i) => ean13(`40012345678${String(i)}`));
    createProduct(store, ctx, { name: 'Viele', eans });
    expect(addProductEan(store, ctx, ID(1), 1, '4006381333931')).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'code', code: 'too-many', params: { max: 10 } }],
    });
  });
});

describe('deleteProduct and the stores (L3)', () => {
  it('takes the product out of every store, so the store can still be saved', () => {
    createProduct(store, ctx, input);
    const shop = createStore(store, ctx, { name: 'Aldi', productIds: [ID(1)] });
    if (!shop.ok) throw new Error('store failed');
    expect(deleteProduct(store, ctx, ID(1), 1).ok).toBe(true);
    const entry = getStore(store, shop.value.id);
    expect(entry?.store.productIds).toEqual([]);
    expect(updateStore(store, ctx, shop.value.id, entry?.version ?? 0, entry?.store).ok).toBe(true);
  });
});

describe('deleteProduct and the pantry', () => {
  it('refuses a product a pantry item points to, deletes an unused one, undo brings it back', () => {
    createProduct(store, ctx, input);
    createPantryItem(store, ctx, {
      name: 'Spaghetti',
      productId: ID(1),
      locationId: 'vorratsschrank',
      staple: false,
    });
    expect(deleteProduct(store, ctx, ID(1), 1)).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'id', code: 'in-use', params: { pantry: 1 } }],
    });
    createProduct(store, ctx, { name: 'Reis' });
    const deleted = deleteProduct(store, ctx, ID(3), 1);
    if (!deleted.ok) throw new Error('delete failed');
    expect(listProducts(store).products.map((e) => e.product.name)).toEqual(['Spaghetti']);
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(listProducts(store).products.map((e) => e.product.name)).toEqual(['Reis', 'Spaghetti']);
  });

  it('a pantry item may only point to an existing product', () => {
    expect(
      createPantryItem(store, ctx, {
        name: 'Spaghetti',
        productId: ID(55),
        locationId: 'vorratsschrank',
        staple: false,
      }),
    ).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'productId', code: 'unknown-product' }],
    });
  });

  it('the pantry snapshot brings the products', () => {
    createProduct(store, ctx, input, 199);
    expect(pantrySnapshot(store, '2026-11-21').products).toEqual(listProducts(store).products);
  });

  it('deleteFood counts products', () => {
    createFood(store, ctx, {
      food: {
        name: 'Dinkelnudeln',
        synonyms: [],
        aisle: 'trockenware',
        season: [],
        available: [1],
        diet: 'vegan',
      },
    });
    createProduct(store, ctx, { name: 'Dinkel-Spirelli', foodId: 'dinkelnudeln' });
    const used = deleteFood(store, ctx, 'dinkelnudeln', 1);
    expect(!used.ok && used.reason === 'invalid' && used.findings[0]).toMatchObject({
      code: 'in-use',
      params: { recipes: 0, pantry: 0, products: 1 },
    });
  });
});

describe('listProducts', () => {
  it('lists by name (de), then id, and counts invalid documents', () => {
    createProduct(store, ctx, { name: 'Zwieback' });
    createProduct(store, ctx, { name: 'Äpfel' });
    store.write({ command: 'test', by: CREW, at: ctx.now }, [
      { type: 'put', kind: 'product', id: 'kaputt', expectedVersion: null, data: { x: 1 } },
    ]);
    const { products, invalid } = listProducts(store);
    expect(products.map((e) => e.product.name)).toEqual(['Äpfel', 'Zwieback']);
    expect(invalid).toBe(1);
  });
});

describe('updateProduct gives the food to stock and purchases without one (V14)', () => {
  it('fills pantry item and purchase in one tx, and undo takes both back', () => {
    createProduct(store, ctx, { name: 'Milch', eans: [] });
    createPantryItem(store, ctx, {
      name: 'Milch',
      productId: ID(1),
      amount: 1,
      unit: 'l',
      locationId: 'kuehlschrank',
      staple: false,
    });
    const purchaseId = ID(50);
    store.write({ command: 'test.seed', by: CREW, at: ctx.now }, [
      {
        type: 'put',
        kind: 'purchase',
        id: purchaseId,
        expectedVersion: null,
        data: {
          id: purchaseId,
          date: '2026-11-20',
          name: 'Milch',
          productId: ID(1),
          amount: 1,
          unit: 'l',
          origin: 'stock-in',
        },
      },
    ]);
    const result = updateProduct(store, ctx, ID(1), 1, {
      name: 'Milch',
      eans: [],
      foodId: 'nudeln',
    });
    if (!result.ok) throw new Error('update failed');
    const foods = (): unknown[] => [
      listPantry(store).items.find((e) => e.item.productId === ID(1))?.item.foodId,
      (store.get('purchase', purchaseId)?.data as { foodId?: string }).foodId,
    ];
    expect(foods()).toEqual(['nudeln', 'nudeln']);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(foods()).toEqual([undefined, undefined]);
  });
});

// Tests booking a stock-in against a real store: one command, sending again books nothing, undo takes product, purchase and pantry back (ADR-012, ADR-026, ADR-028).
import { beforeEach, describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { Basket, BasketLine } from '../domain/model/basket.ts';
import { bookBasketRequest } from '../domain/contract/stock-in.ts';
import type { ShoppingList } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { seedFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { createProduct, listProducts } from './products.ts';
import { getCurrentList, listEvents } from './shopping.ts';
import { sendShoppingEvents } from './shopping-events.ts';
import { bookBasket, findProductByCode, recentBasketCodes } from './stock-in.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-11-21T09:00:00.000Z';
const NEW_CODE = '96385074';

let store: DocumentStore;
let ctx: CommandContext;
let noodlesId: string;

const line = (n: number, extra: Partial<BasketLine>): BasketLine => ({
  eventId: id(n),
  name: 'Zeile',
  at: AT,
  ...extra,
});
const basket = (lines: BasketLine[]): Basket => ({
  basketId: id(400),
  origin: 'stock-in',
  lines,
  confirmedAt: AT,
});

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: id(999), now: '2026-11-21T10:00:00.000Z', newId: () => id(1000 + (ids += 1)) };
  seedFoods(store, ctx, foodCatalog);
  const created = createProduct(
    store,
    ctx,
    {
      name: 'Testnudeln',
      foodId: 'nudeln',
      eans: ['4006381333931'],
      pack: { amount: 500, unit: 'g' },
    },
    199,
  );
  if (!created.ok) throw new Error(created.reason);
  noodlesId = created.value.id;
});

const both = (): BasketLine[] => [
  line(1, { productId: noodlesId, code: '4006381333931', name: 'Testnudeln', packs: 2 }),
  line(2, { code: NEW_CODE, name: NEW_CODE, newProduct: { code: NEW_CODE } }),
];

describe('findProductByCode', () => {
  it('finds by code in normal form, also from raw text', () => {
    expect(findProductByCode(store, '4006381333931')?.product.id).toBe(noodlesId);
    expect(findProductByCode(store, ' 4006381333931 ')?.product.id).toBe(noodlesId);
    expect(findProductByCode(store, NEW_CODE)).toBeUndefined();
    expect(findProductByCode(store, 'kein Code')).toBeUndefined();
  });
});

describe('bookBasket', () => {
  it('books products, purchases and pantry items in one command', () => {
    const result = bookBasket(store, ctx, basket(both()));
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.booked).toEqual({ purchases: 2, pantryItems: 2 });
    const created = findProductByCode(store, NEW_CODE)?.product;
    expect(created).toMatchObject({ name: NEW_CODE, eans: [NEW_CODE] });
    expect(result.value.products).toEqual([{ eventId: id(2), productId: created?.id }]);
    const changes = store.changesOfTx(result.value.tx ?? 0);
    expect(new Set(changes.map((change) => change.command))).toEqual(
      new Set(['pantry.book-basket']),
    );
    expect(changes.map((change) => change.kind).sort()).toEqual([
      'pantry-item',
      'pantry-item',
      'product',
      'purchase',
      'purchase',
    ]);
    const noodles = listPantry(store).items.find((entry) => entry.item.productId === noodlesId);
    expect(noodles?.item).toMatchObject({ amount: 1000, unit: 'g', locationId: 'vorratsschrank' });
  });

  it('books nothing when the same basket comes again and names the same products', () => {
    const first = bookBasket(store, ctx, basket(both()));
    const second = bookBasket(store, ctx, basket(both()));
    if (!first.ok || !second.ok) throw new Error('not ok');
    expect(second.value).toEqual({
      booked: { purchases: 0, pantryItems: 0 },
      products: first.value.products,
      tx: null,
    });
    expect(listPantry(store).items).toHaveLength(2);
    expect(listProducts(store).products).toHaveLength(2);
  });

  it('takes product, purchases and pantry items back with undo', () => {
    const result = bookBasket(store, ctx, basket(both()));
    if (!result.ok) throw new Error(result.reason);
    const undone = undoTx(store, ctx, result.value.tx ?? 0);
    expect(undone.ok).toBe(true);
    expect(listPantry(store).items).toEqual([]);
    expect(store.list('purchase')).toEqual([]);
    expect(listProducts(store).products.map((entry) => entry.product.id)).toEqual([noodlesId]);
  });

  it('rejects a code not in normal form, unknown foods and locations', () => {
    const result = bookBasket(
      store,
      ctx,
      basket([
        line(1, { code: '036000291452', foodId: 'gibtsnicht', locationId: 'keller' }),
        line(2, { newProduct: { code: '4006381333932' } }),
      ]),
    );
    expect(result).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [
        { level: 'error', path: 'lines.0.code', code: 'bad-code' },
        { level: 'error', path: 'lines.0.foodId', code: 'unknown-food' },
        { level: 'error', path: 'lines.0.locationId', code: 'unknown-location' },
        { level: 'error', path: 'lines.1.newProduct.code', code: 'bad-code' },
      ],
    });
  });
});

describe('bookBasket with addCode (V5)', () => {
  it('gives the new code to the chosen product in the same command, undo takes it back', () => {
    const result = bookBasket(
      store,
      ctx,
      basket([
        line(1, { productId: noodlesId, code: NEW_CODE, name: 'Testnudeln', addCode: true }),
      ]),
    );
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.products).toEqual([]);
    expect(findProductByCode(store, NEW_CODE)?.product.id).toBe(noodlesId);
    expect(listProducts(store).products).toHaveLength(1);
    expect(undoTx(store, ctx, result.value.tx ?? 0).ok).toBe(true);
    expect(findProductByCode(store, NEW_CODE)).toBeUndefined();
    expect(findProductByCode(store, '4006381333931')?.product.id).toBe(noodlesId);
  });

  it('books without the code and reports codeTaken when another product has it', () => {
    const penne = createProduct(store, ctx, { name: 'Penne', eans: [NEW_CODE] });
    if (!penne.ok) throw new Error(penne.reason);
    const result = bookBasket(
      store,
      ctx,
      basket([
        line(1, { productId: noodlesId, code: NEW_CODE, name: 'Testnudeln', addCode: true }),
      ]),
    );
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.booked).toEqual({ purchases: 1, pantryItems: 1 });
    expect(result.value.products).toEqual([
      { eventId: id(1), productId: noodlesId, codeTaken: true },
    ]);
    expect(findProductByCode(store, NEW_CODE)?.product.id).toBe(penne.value.id);
    expect(listPantry(store).items[0]?.item.productId).toBe(noodlesId);
  });
});

describe('bookBasket from the shop', () => {
  const LIST = id(700);
  const putList = (): void => {
    const list: ShoppingList = {
      id: LIST,
      createdAt: '2026-11-20T10:00:00.000Z',
      from: '2026-11-21',
      to: '2026-11-27',
      lines: [
        {
          key: 'nudeln|mass',
          name: 'Nudeln',
          foodId: 'nudeln',
          productId: noodlesId,
          pack: { amount: 500, unit: 'g' },
          packs: 2,
          aisle: 'trockenware',
          inPantry: false,
          manual: false,
          recipeIds: [],
        },
      ],
    };
    const written = store.write({ command: 'test', by: ctx.by, at: ctx.now }, [
      { type: 'put', kind: 'shopping-list', id: LIST, expectedVersion: null, data: list },
    ]);
    if (!written.ok) throw new Error('list');
  };
  const shop = (lines: BasketLine[], basketId = id(401)): Basket => ({
    ...basket(lines),
    basketId,
    origin: 'basket',
  });

  it('ticks off the line on the list with via basket and fills the pantry once', () => {
    putList();
    const result = bookBasket(store, ctx, shop(both()));
    if (!result.ok) throw new Error(result.reason);
    const events = listEvents(store, LIST).map((entry) => entry.event);
    expect(events).toEqual([
      expect.objectContaining({
        key: 'nudeln|mass',
        basedOn: null,
        status: 'bought',
        via: 'basket',
        at: AT,
        by: ctx.by,
        receivedAt: ctx.now,
      }),
    ]);
    expect(listPantry(store).items).toHaveLength(2);
    expect(store.list('purchase')).toHaveLength(2);
    // A device that ticked the same line off without network books nothing more.
    const late = sendShoppingEvents(store, ctx, [
      { id: id(800), listId: LIST, key: 'nudeln|mass', basedOn: null, status: 'bought', at: AT },
    ]);
    if (!late.ok) throw new Error(late.reason);
    expect(late.value.booked).toEqual({ purchases: 0, pantryItems: 0 });
    expect(listPantry(store).items).toHaveLength(2);
  });

  it('undo takes the event on the list back together with the booking', () => {
    putList();
    const result = bookBasket(store, ctx, shop(both()));
    if (!result.ok) throw new Error(result.reason);
    expect(undoTx(store, ctx, result.value.tx ?? 0).ok).toBe(true);
    expect(listEvents(store, LIST)).toEqual([]);
    expect(getCurrentList(store)?.list.id).toBe(LIST);
  });

  it('makes one product of the same new code from two devices and reports the merge', () => {
    const fromA = bookBasket(store, ctx, shop([both()[1] as BasketLine], id(402)));
    const fromB = bookBasket(
      store,
      ctx,
      shop([line(3, { code: NEW_CODE, name: NEW_CODE, newProduct: { code: NEW_CODE } })], id(403)),
    );
    if (!fromA.ok || !fromB.ok) throw new Error('not ok');
    const [a] = fromA.value.products;
    const [b] = fromB.value.products;
    expect(a?.merged).toBeUndefined();
    expect(b).toEqual({ eventId: id(3), productId: a?.productId, merged: true });
    expect(listProducts(store).products).toHaveLength(2);
    expect(listPantry(store).items).toHaveLength(2);
  });

  it('takes the old format without origin as stock-in', () => {
    const old: Partial<Basket> = basket(both());
    delete old.origin;
    const parsed = bookBasketRequest.parse(old);
    expect(parsed.origin).toBe('stock-in');
    const result = bookBasket(store, ctx, parsed);
    if (!result.ok) throw new Error(result.reason);
    expect(store.list('purchase').map((doc) => (doc.data as { origin: string }).origin)).toEqual([
      'stock-in',
      'stock-in',
    ]);
  });
});

describe('recentBasketCodes', () => {
  it('names the codes bought with a basket in the last two days, not those stocked in', () => {
    const inShop = bookBasket(store, ctx, {
      ...basket([both()[0] as BasketLine]),
      origin: 'basket',
    });
    const atHome = bookBasket(store, ctx, {
      ...basket([line(5, { code: NEW_CODE, name: NEW_CODE, newProduct: { code: NEW_CODE } })]),
      basketId: id(405),
    });
    if (!inShop.ok || !atHome.ok) throw new Error('not ok');
    expect(recentBasketCodes(store, '2026-11-21')).toEqual([
      { code: '4006381333931', date: '2026-11-21' },
    ]);
    expect(recentBasketCodes(store, '2026-11-23')).toHaveLength(1);
    expect(recentBasketCodes(store, '2026-11-24')).toEqual([]);
  });
});

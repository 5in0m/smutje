// Tests the shopping list use cases on an in-memory store: preview, create (matches an existing list), refresh, lines, products, events, undo, encryption (ADR-007, ADR-013, ADR-017).
import { beforeEach, describe, expect, it } from 'vitest';
import { shoppingSnapshotResponse, type DeviceEvent } from '../domain/contract/shopping.ts';
import type { Food, LineStatus, RecipeDraft } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPantryItem } from './pantry.ts';
import { createPlanEntry, deletePlanEntry, listPlan } from './plan.ts';
import { createProduct } from './products.ts';
import { createRecipe } from './recipes.ts';
import { sendShoppingEvents } from './shopping-events.ts';
import {
  addShoppingLine,
  setShoppingLineAmount,
  setShoppingLineProduct,
} from './shopping-lines.ts';
import {
  createShoppingList,
  getCurrentList,
  listEvents,
  planChangeCount,
  previewShoppingList,
  refreshShoppingList,
} from './shopping.ts';
import { shoppingSnapshot } from './snapshot.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ev = (n: number): string => `00000000-0000-4000-8000-${String(900000 + n).padStart(12, '0')}`;
const CREW = id(999);
const WEEK = { from: '2026-11-23', to: '2026-11-29' };
const food = (foodId: string, name: string, aisle: Food['aisle']): Food => ({
  id: foodId,
  name,
  synonyms: [],
  aisle,
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
});
const draft: RecipeDraft = {
  title: 'Spaghetti mit Zwiebeln',
  basis: { kind: 'person' },
  ingredients: [
    { amount: 100, unit: 'g', name: 'Spaghetti', foodId: 'spaghetti' },
    { amount: 0.5, unit: 'stueck', name: 'Zwiebel', foodId: 'zwiebel' },
    { name: 'Salz', foodId: 'salz' },
  ],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};

let db: ReturnType<typeof openDatabase>;
let store: DocumentStore;
let ctx: CommandContext;
let recipeId: string;

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: CREW, now: '2026-11-23T10:00:00.000Z', newId: () => id((ids += 1)) };
  const foods = [
    food('spaghetti', 'Spaghetti', 'trockenware'),
    food('zwiebel', 'Zwiebel', 'gemuese'),
    { ...food('salz', 'Salz', 'gewuerze'), basic: false }, // M9: unticked, so the tests keep a salt line
  ];
  store.write(
    { command: 'food.seed', by: 'system', at: ctx.now },
    foods.map((f) => ({ type: 'put', kind: 'food', id: f.id, expectedVersion: null, data: f })),
  );
  const recipe = createRecipe(store, ctx, draft);
  recipeId = recipe.ok ? recipe.value.id : '';
  for (const [date, persons] of [
    ['2026-11-23', 4],
    ['2026-11-25', 2],
  ] as const) {
    createPlanEntry(store, ctx, { date, mealId: 'abend', recipeId, persons });
  }
});

/** Creates the list of the week and gives its id. */
function createWeek(): string {
  const result = createShoppingList(store, ctx, WEEK);
  if (!result.ok) throw new Error(result.reason);
  return result.value.id;
}
const event = (
  n: number,
  listId: string,
  key: string,
  status: LineStatus,
  basedOn: number | null = null,
  extra: Partial<DeviceEvent> = {},
): DeviceEvent => ({
  id: ev(n),
  listId,
  key,
  basedOn: basedOn === null ? null : ev(basedOn),
  status,
  at: `2026-11-23T11:0${String(n % 10)}:00.000Z`,
  ...extra,
});
const send = (...events: DeviceEvent[]) => {
  const result = sendShoppingEvents(store, ctx, events);
  if (!result.ok) throw new Error(result.reason);
  return result.value;
};
const currentVersion = (): number => getCurrentList(store)?.version ?? 0;
const keys = (): string[] => getCurrentList(store)?.list.lines.map((line) => line.key) ?? [];

describe('previewShoppingList', () => {
  it('computes the lines and writes nothing', () => {
    const seq = store.lastSeq();
    const preview = previewShoppingList(store, WEEK);
    expect(preview.lines.map((line) => [line.key, line.amount])).toEqual([
      ['zwiebel|stueck', 3],
      ['spaghetti|mass', 600],
      ['salz|-', undefined],
    ]);
    expect(preview.diff).toBeUndefined();
    expect(store.lastSeq()).toBe(seq);
  });

  it('shows the difference to the current list', () => {
    createWeek();
    createPantryItem(store, ctx, {
      name: 'Spaghetti',
      foodId: 'spaghetti',
      amount: 200,
      unit: 'g',
      locationId: 'vorratsschrank',
      staple: false,
    });
    const diff = previewShoppingList(store, WEEK).diff;
    expect(diff?.changed.map((c) => [c.before.amount, c.after.amount])).toEqual([[600, 400]]);
  });
});

describe('createShoppingList', () => {
  it('stores the list encrypted', () => {
    const listId = createWeek();
    expect(getCurrentList(store)).toMatchObject({
      version: 1,
      list: { id: listId, createdAt: ctx.now, ...WEEK },
    });
    const row = db.prepare("SELECT data FROM documents WHERE kind = 'shopping-list'").get() as {
      data: string;
    };
    expect(row.data.startsWith('enc1.')).toBe(true);
    expect(row.data).not.toContain('Spaghetti');
  });

  it('a second create keeps the list, its id, own lines and the events of remaining keys; only the range changes', () => {
    const first = createWeek();
    addShoppingLine(store, ctx, first, { version: 1, name: 'Kerzen' });
    send(event(1, first, 'salz|-', 'bought'));
    const range = { from: '2026-11-23', to: '2026-11-30' };
    const result = createShoppingList(store, ctx, { ...range, replace: true });
    expect(result).toMatchObject({ ok: true, value: { id: first, version: 3 } });
    expect(getCurrentList(store)?.list).toMatchObject({ id: first, ...range });
    expect(keys()).toContain('name|kerzen|-');
    expect(store.get('shopping-list', first)).toBeDefined();
    expect(listEvents(store, first)).toHaveLength(0); // bought line dropped with the new range
  });

  it('without a list makes one', () => {
    createWeek();
    expect(getCurrentList(store)?.version).toBe(1);
    expect(store.list('shopping-list')).toHaveLength(1);
  });

  it('rejects a range that ends before it starts', () => {
    expect(createShoppingList(store, ctx, { from: '2026-11-29', to: '2026-11-23' })).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ path: 'to', code: 'range' }],
    });
  });
});

describe('refreshShoppingList', () => {
  it('keeps events of remaining keys, bought and manual lines; drops the rest with events', () => {
    const listId = createWeek();
    addShoppingLine(store, ctx, listId, { version: 1, name: 'Frische Hefe' });
    send(
      event(1, listId, 'spaghetti|mass', 'bought'),
      event(2, listId, 'zwiebel|stueck', 'not-bought'),
      event(3, listId, 'salz|-', 'bought'),
    );
    createPantryItem(store, ctx, {
      name: 'Salz',
      foodId: 'salz',
      locationId: 'vorratsschrank',
      staple: true,
    });
    createPantryItem(store, ctx, {
      name: 'Zwiebeln',
      foodId: 'zwiebel',
      amount: 5,
      unit: 'stueck',
      locationId: 'vorratsschrank',
      staple: false,
    });
    const result = refreshShoppingList(store, ctx, listId, currentVersion());
    expect(result).toMatchObject({ ok: true, value: { version: 3 } });
    expect(keys()).toEqual(['spaghetti|mass', 'salz|-', 'name|frische hefe|-']);
    expect(listEvents(store, listId).map((e) => e.event.id)).toEqual([ev(1), ev(3)]);
  });

  it('changes the range: plan lines follow it, own open lines stay, bought lines the plan no longer needs go with their events', () => {
    const listId = createWeek();
    addShoppingLine(store, ctx, listId, { version: 1, name: 'Kerzen' });
    send(event(1, listId, 'spaghetti|mass', 'bought'));
    const result = refreshShoppingList(store, ctx, listId, currentVersion(), {
      from: '2026-12-01',
      to: '2026-12-07',
    });
    expect(result.ok).toBe(true);
    expect(getCurrentList(store)?.list).toMatchObject({ from: '2026-12-01', to: '2026-12-07' });
    expect(keys()).toEqual(['name|kerzen|-']);
    expect(listEvents(store, listId)).toHaveLength(0);
  });

  it('a bought line the plan needs more of is open again, with the remainder and without its events', () => {
    const listId = createWeek();
    send(event(1, listId, 'spaghetti|mass', 'bought'));
    createPlanEntry(store, ctx, { date: '2026-11-24', mealId: 'abend', recipeId, persons: 4 });
    expect(refreshShoppingList(store, ctx, listId, currentVersion()).ok).toBe(true);
    const spaghetti = getCurrentList(store)?.list.lines.find((l) => l.key === 'spaghetti|mass');
    expect(spaghetti).toMatchObject({ amount: 400, openedAt: ctx.now }); // 1000 g needed, the 600 g bought sit in the pantry;
    expect(listEvents(store, listId)).toHaveLength(0);
  });

  it('an own amount on a plan line stays after refresh and is no plan change (E22)', () => {
    const listId = createWeek();
    const before = planChangeCount(store);
    const set = setShoppingLineAmount(store, ctx, listId, {
      version: currentVersion(),
      key: 'spaghetti|mass',
      amount: 900,
      unit: 'g',
    });
    expect(set.ok).toBe(true);
    expect(planChangeCount(store)).toBe(before);
    expect(refreshShoppingList(store, ctx, listId, currentVersion()).ok).toBe(true);
    expect(getCurrentList(store)?.list.lines.find((l) => l.key === 'spaghetti|mass')).toMatchObject(
      {
        amount: 900,
        planAmount: { amount: 600, unit: 'g' },
      },
    );
  });

  it('refuses a range that ends before it starts', () => {
    const listId = createWeek();
    expect(
      refreshShoppingList(store, ctx, listId, 1, { from: '2026-11-29', to: '2026-11-23' }),
    ).toMatchObject({ ok: false, reason: 'invalid', findings: [{ path: 'to', code: 'range' }] });
  });

  it('answers conflict for an old version also with a range', () => {
    const listId = createWeek();
    addShoppingLine(store, ctx, listId, { version: 1, name: 'Hefe' });
    expect(
      refreshShoppingList(store, ctx, listId, 1, { from: '2026-12-01', to: '2026-12-07' }),
    ).toMatchObject({ ok: false, reason: 'conflict', actualVersion: 2 });
  });

  it('answers not-found for another list and conflict for an old version', () => {
    const listId = createWeek();
    expect(refreshShoppingList(store, ctx, id(12345), 1)).toEqual({
      ok: false,
      reason: 'not-found',
    });
    addShoppingLine(store, ctx, listId, { version: 1, name: 'Hefe' });
    expect(refreshShoppingList(store, ctx, listId, 1)).toMatchObject({
      ok: false,
      reason: 'conflict',
      actualVersion: 2,
    });
  });
});

describe('addShoppingLine and setShoppingLineProduct', () => {
  it('adds a manual line, matched to a food when the rules know it', () => {
    const listId = createWeek();
    addShoppingLine(store, ctx, listId, {
      version: 1,
      name: '  Frische  Hefe ',
      amount: 1,
      unit: 'packung',
    });
    addShoppingLine(store, ctx, listId, { version: 2, name: 'Zwiebeln' });
    const lines = getCurrentList(store)?.list.lines ?? [];
    expect(lines.find((line) => line.key === 'name|frische hefe|packung')).toEqual({
      key: 'name|frische hefe|packung',
      name: 'Frische  Hefe',
      amount: 1,
      unit: 'packung',
      aisle: 'sonstiges',
      inPantry: false,
      manual: true,
      recipeIds: [],
      addedAt: ctx.now,
    });
    expect(lines.find((line) => line.key === 'zwiebel|-')).toMatchObject({
      foodId: 'zwiebel',
      aisle: 'gemuese',
      manual: true,
    });
    expect(addShoppingLine(store, ctx, listId, { version: 3, name: 'zwiebeln' })).toMatchObject({
      ok: false,
      findings: [{ path: 'name', code: 'duplicate-line' }],
    });
  });

  it('takes a chosen food over the matching rules, with the name as typed', () => {
    const listId = createWeek();
    expect(
      addShoppingLine(store, ctx, listId, {
        version: 1,
        name: 'Zwiebelnudeln',
        foodId: 'spaghetti',
      }).ok,
    ).toBe(true);
    expect(getCurrentList(store)?.list.lines.find((l) => l.key === 'spaghetti|-')).toMatchObject({
      name: 'Zwiebelnudeln',
      foodId: 'spaghetti',
      aisle: 'trockenware',
      addedAt: ctx.now,
    });
  });

  it('takes one pack of a chosen product, with its price and food', () => {
    const listId = createWeek();
    const product = createProduct(
      store,
      ctx,
      { name: 'Zwiebeln 1 kg', foodId: 'zwiebel', eans: [], pack: { amount: 1, unit: 'kg' } },
      149,
    );
    const productId = product.ok ? product.value.id : '';
    expect(
      addShoppingLine(store, ctx, listId, {
        version: 1,
        name: 'Zwiebeln',
        productId,
        foodId: 'salz',
      }).ok,
    ).toBe(true);
    expect(getCurrentList(store)?.list.lines.find((l) => l.name === 'Zwiebeln')).toMatchObject({
      key: 'zwiebel|-',
      foodId: 'zwiebel',
      aisle: 'gemuese',
      productId,
      productName: 'Zwiebeln 1 kg',
      pack: { amount: 1, unit: 'kg' },
      packs: 1,
      unitPriceCents: 149,
    });
  });

  it('refuses an unknown product or food', () => {
    const listId = createWeek();
    expect(
      addShoppingLine(store, ctx, listId, { version: 1, name: 'Etwas', productId: id(4242) }),
    ).toMatchObject({ ok: false, findings: [{ path: 'productId', code: 'unknown-product' }] });
    expect(
      addShoppingLine(store, ctx, listId, { version: 1, name: 'Etwas', foodId: 'gibtsnicht' }),
    ).toMatchObject({ ok: false, findings: [{ path: 'foodId', code: 'unknown-food' }] });
  });

  it('adds without version onto the current version, and the same line twice only once (ADR-043)', () => {
    const listId = createWeek();
    addShoppingLine(store, ctx, listId, { version: 1, name: 'Kerzen' });
    const first = addShoppingLine(store, ctx, listId, { name: 'Milch', key: 'name|milch|-' });
    expect(first).toMatchObject({ ok: true, value: { version: 3 } });
    const tx = store.lastSeq();
    const again = addShoppingLine(store, ctx, listId, { name: 'Milch', key: 'name|milch|-' });
    expect(again).toEqual({ ok: true, value: { version: 3, tx } });
    expect(store.lastSeq()).toBe(tx);
    expect(keys().filter((key) => key === 'name|milch|-')).toHaveLength(1);
    expect(addShoppingLine(store, ctx, listId, { version: 3, name: 'Milch' })).toMatchObject({
      ok: false,
      findings: [{ path: 'name', code: 'duplicate-line' }],
    });
  });

  it('takes the computed key over the one the device sent (ADR-043)', () => {
    const listId = createWeek();
    expect(
      addShoppingLine(store, ctx, listId, { name: 'Zwiebeln', key: 'name|zwiebeln|-' }).ok,
    ).toBe(true);
    expect(keys()).toContain('zwiebel|-');
    expect(keys()).not.toContain('name|zwiebeln|-');
  });

  it('sets the product with packs and price, and takes it off again', () => {
    const listId = createWeek();
    const product = createProduct(
      store,
      ctx,
      {
        name: 'Spaghetti',
        foodId: 'spaghetti',
        eans: [],
        pack: { amount: 500, unit: 'g' },
      },
      199,
    );
    const productId = product.ok ? product.value.id : '';
    expect(
      setShoppingLineProduct(store, ctx, listId, { version: 1, key: 'spaghetti|mass', productId })
        .ok,
    ).toBe(true);
    const line = () => getCurrentList(store)?.list.lines.find((l) => l.key === 'spaghetti|mass');
    expect(line()).toMatchObject({
      productId,
      productName: 'Spaghetti',
      packs: 2,
      pack: { amount: 500, unit: 'g' },
      unitPriceCents: 199,
    });
    setShoppingLineProduct(store, ctx, listId, {
      version: 2,
      key: 'spaghetti|mass',
      productId: null,
    });
    expect(line()).toEqual({
      key: 'spaghetti|mass',
      name: 'Spaghetti',
      foodId: 'spaghetti',
      amount: 600,
      unit: 'g',
      aisle: 'trockenware',
      inPantry: false,
      manual: false,
      recipeIds: [recipeId],
    });
    expect(
      setShoppingLineProduct(store, ctx, listId, {
        version: 3,
        key: 'nichts',
        productId: id(4242),
      }),
    ).toMatchObject({
      ok: false,
      findings: [{ code: 'unknown-line' }, { code: 'unknown-product' }],
    });
  });
});

describe('sendShoppingEvents', () => {
  it('accepts, sets account and arrival, and counts a repeat as duplicate without writing', () => {
    const listId = createWeek();
    const first = send(event(1, listId, 'salz|-', 'bought'));
    expect(first).toEqual({
      results: [{ eventId: ev(1), result: 'accepted' }],
      tx: expect.any(Number) as number,
      booked: { purchases: 1, pantryItems: 1 },
    });
    expect(listEvents(store, listId)[0]?.event).toMatchObject({
      by: CREW,
      receivedAt: ctx.now,
      status: 'bought',
    });
    const seq = store.lastSeq();
    expect(send(event(1, listId, 'salz|-', 'bought'))).toEqual({
      results: [{ eventId: ev(1), result: 'duplicate' }],
      tx: null,
      booked: { purchases: 0, pantryItems: 0 },
    });
    expect(store.lastSeq()).toBe(seq);
  });

  it('names every rejection and lets the others through', () => {
    const listId = createWeek();
    send(
      event(1, listId, 'salz|-', 'bought'),
      event(2, listId, 'zwiebel|stueck', 'bought'),
      event(3, listId, 'zwiebel|stueck', 'not-bought'),
    );
    const result = send(
      event(10, id(777), 'salz|-', 'bought'),
      event(11, listId, 'nichts|-', 'bought'),
      event(12, listId, 'salz|-', 'not-bought', 99),
      event(13, listId, 'spaghetti|mass', 'discarded'),
      event(14, listId, 'salz|-', 'bought', 1, { resolves: [ev(2)] }),
      event(15, listId, 'spaghetti|mass', 'bought', null, { again: true }),
      event(16, listId, 'spaghetti|mass', 'not-bought'),
      event(17, listId, 'spaghetti|mass', 'discarded', 16),
    );
    expect(result.results).toEqual([
      { eventId: ev(10), result: 'rejected', reason: 'unknown-list' },
      { eventId: ev(11), result: 'rejected', reason: 'unknown-line' },
      { eventId: ev(12), result: 'rejected', reason: 'unknown-basedOn' },
      { eventId: ev(13), result: 'rejected', reason: 'bad-transition' },
      { eventId: ev(14), result: 'rejected', reason: 'stale-resolve' },
      { eventId: ev(15), result: 'rejected', reason: 'bad-transition' },
      { eventId: ev(16), result: 'accepted' },
      { eventId: ev(17), result: 'accepted' },
    ]);
  });

  it('takes „Anderswo planen“: planned with a store after planned, books nothing (ADR-014)', () => {
    const listId = createWeek();
    const shop = { storeId: id(500) };
    const result = send(
      event(1, listId, 'salz|-', 'planned', null, shop),
      event(2, listId, 'salz|-', 'planned', 1, { storeId: id(501) }),
      event(3, listId, 'zwiebel|stueck', 'planned'),
      event(4, listId, 'spaghetti|mass', 'bought', null, shop),
      event(5, listId, 'salz|-', 'bought', 2),
    );
    expect(result.results.map((r) => r.reason ?? r.result)).toEqual([
      'accepted',
      'accepted',
      'bad-transition',
      'bad-transition',
      'accepted',
    ]);
    expect(result.booked).toEqual({ purchases: 1, pantryItems: 1 });
    expect(listEvents(store, listId)[0]?.event.storeId).toBe(id(500));
  });

  it('keeps both sides of a double purchase until one event resolves it with the status of a head', () => {
    const listId = createWeek();
    send(event(1, listId, 'salz|-', 'bought'), event(2, listId, 'salz|-', 'bought'));
    const snapshot = () => shoppingSnapshot(store, [], '2026-11-23');
    expect(snapshot().events.map((e) => e.id)).toEqual([ev(1), ev(2)]);
    expect(
      send(event(3, listId, 'salz|-', 'bought', 1, { resolves: [ev(1)] })).results[0],
    ).toMatchObject({ reason: 'stale-resolve' });
    expect(
      send(event(4, listId, 'salz|-', 'not-bought', 1, { resolves: [ev(2)] })).results[0],
    ).toMatchObject({ reason: 'bad-transition' });
    expect(
      send(event(5, listId, 'salz|-', 'bought', 1, { resolves: [ev(2)], again: true })).results[0],
    ).toMatchObject({ result: 'accepted' });
    expect(send(event(6, listId, 'salz|-', 'bought', 2)).results[0]).toMatchObject({
      reason: 'bad-transition',
    });
  });

  it('undo of the sending removes its events', () => {
    const listId = createWeek();
    const { tx } = send(
      event(1, listId, 'salz|-', 'bought'),
      event(2, listId, 'zwiebel|stueck', 'bought'),
    );
    expect(undoTx(store, ctx, tx ?? 0).ok).toBe(true);
    expect(listEvents(store, listId)).toEqual([]);
    expect(store.list('purchase')).toEqual([]);
    expect(store.list('pantry-item')).toEqual([]);
  });

  it('books a purchase without pantry item for toPantry false, and undo takes both back (ADR-046)', () => {
    const listId = createWeek();
    const { tx, booked } = send(
      event(1, listId, 'salz|-', 'bought', null, { toPantry: false }),
      event(2, listId, 'zwiebel|stueck', 'bought'),
    );
    expect(booked).toEqual({ purchases: 2, pantryItems: 1 });
    expect(
      store
        .list('purchase')
        .map((doc) => doc.id)
        .sort(),
    ).toEqual([ev(1), ev(2)]);
    expect(store.list('pantry-item').map((doc) => (doc.data as { name: string }).name)).toEqual([
      'Zwiebel',
    ]);
    expect(store.changesOfTx(tx ?? 0).filter((c) => c.kind === 'pantry-item')).toHaveLength(1);
    expect(undoTx(store, ctx, tx ?? 0).ok).toBe(true);
    expect(store.list('purchase')).toEqual([]);
    expect(store.list('pantry-item')).toEqual([]);
  });

  it('books purchases and pantry items in the same command as the events', () => {
    const listId = createWeek();
    const { tx, booked } = send(
      event(1, listId, 'spaghetti|mass', 'bought'),
      event(2, listId, 'zwiebel|stueck', 'not-bought'),
    );
    expect(booked).toEqual({ purchases: 1, pantryItems: 1 });
    expect(new Set(store.changesOfTx(tx ?? 0).map((change) => change.kind))).toEqual(
      new Set(['shopping-event', 'purchase', 'pantry-item']),
    );
    expect(store.get('purchase', ev(1))?.data).toEqual({
      id: ev(1),
      date: '2026-11-23',
      name: 'Spaghetti',
      foodId: 'spaghetti',
      amount: 600,
      unit: 'g',
      origin: 'shopping',
    });
    expect(store.list('pantry-item').map((doc) => doc.data)).toEqual([
      expect.objectContaining({
        name: 'Spaghetti',
        amount: 600,
        unit: 'g',
        locationId: 'vorratsschrank',
      }),
    ]);
  });

  it('sending the same batch again books nothing', () => {
    const listId = createWeek();
    const batch = [event(1, listId, 'spaghetti|mass', 'bought')];
    send(...batch);
    const seq = store.lastSeq();
    expect(send(...batch).booked).toEqual({ purchases: 0, pantryItems: 0 });
    expect(store.lastSeq()).toBe(seq);
    expect(store.list('purchase')).toHaveLength(1);
    expect(store.list('pantry-item')).toHaveLength(1);
  });

  it('books a double purchase once, a second time only with „Beide haben gekauft“', () => {
    const listId = createWeek();
    send(event(1, listId, 'salz|-', 'bought'));
    expect(send(event(2, listId, 'salz|-', 'bought')).booked).toEqual({
      purchases: 0,
      pantryItems: 0,
    });
    const both = send(event(3, listId, 'salz|-', 'bought', 1, { resolves: [ev(2)], again: true }));
    expect(both.booked).toEqual({ purchases: 1, pantryItems: 1 });
    expect(
      store
        .list('purchase')
        .map((doc) => doc.id)
        .sort(),
    ).toEqual([ev(1), ev(3)]);
  });
});

describe('planChangeCount (E10)', () => {
  const removePlan = (): void => {
    for (const { entry, version } of listPlan(store, { from: '2026-11-01' }).entries) {
      deletePlanEntry(store, ctx, entry.id, version);
    }
  };

  it('is 0 without a list and with an unchanged plan; own lines are not „fällt weg“', () => {
    expect(planChangeCount(store)).toBe(0);
    const listId = createWeek();
    addShoppingLine(store, ctx, listId, { version: 1, name: 'Kaffee' });
    expect(planChangeCount(store)).toBe(0);
    const removed = previewShoppingList(store, WEEK).diff?.removed ?? [];
    expect(removed.map((line) => line.key)).toEqual([]);
  });

  it('counts lines the plan no longer needs, but not bought or own ones', () => {
    const listId = createWeek();
    addShoppingLine(store, ctx, listId, { version: 1, name: 'Kaffee' });
    removePlan();
    expect(planChangeCount(store)).toBe(3);
    send(event(1, listId, 'salz|-', 'bought'));
    expect(planChangeCount(store)).toBe(2);
    const removed = previewShoppingList(store, WEEK).diff?.removed ?? [];
    expect(removed.map((line) => line.key).sort()).toEqual(['spaghetti|mass', 'zwiebel|stueck']);
  });

  it('counts a line that is open again', () => {
    const listId = createWeek();
    send(event(1, listId, 'spaghetti|mass', 'bought'));
    expect(planChangeCount(store)).toBe(0);
    createPlanEntry(store, ctx, { date: '2026-11-24', mealId: 'abend', recipeId, persons: 4 });
    expect(planChangeCount(store)).toBe(2);
    expect(previewShoppingList(store, WEEK).diff?.reopened.map((l) => l.key)).toEqual([
      'spaghetti|mass',
    ]);
  });

  it('counts a dish that is added', () => {
    createWeek();
    createPlanEntry(store, ctx, { date: '2026-11-24', mealId: 'abend', recipeId, persons: 4 });
    expect(planChangeCount(store)).toBe(2);
    expect(previewShoppingList(store, WEEK).diff?.changed).toHaveLength(2);
  });
});

describe('previewShoppingList with a new range', () => {
  it('shows bought lines the plan no longer needs as removed and lines needed again as reopened', () => {
    const listId = createWeek();
    send(event(1, listId, 'spaghetti|mass', 'bought'), event(2, listId, 'salz|-', 'bought'));
    const none = previewShoppingList(store, { from: '2026-12-01', to: '2026-12-07' }).diff;
    expect(none?.removed.map((l) => l.key).sort()).toEqual([
      'salz|-',
      'spaghetti|mass',
      'zwiebel|stueck',
    ]);
    const again = previewShoppingList(store, { from: '2026-11-23', to: '2026-11-30' }).diff;
    // The bought spaghetti sit in the pantry now, so the plan needs no more of them.
    expect(again?.reopened.map((l) => l.key)).toEqual(['salz|-']);
    expect(again?.removed.map((l) => l.key)).toEqual(['spaghetti|mass']);
  });
});

describe('shoppingSnapshot', () => {
  it('fits the answer schema, with the people it is given', () => {
    expect(shoppingSnapshotResponse.parse(shoppingSnapshot(store, [], '2026-11-23'))).toMatchObject(
      {
        list: null,
        events: [],
      },
    );
    const listId = createWeek();
    send(event(1, listId, 'salz|-', 'bought'));
    const snapshot = shoppingSnapshotResponse.parse(
      shoppingSnapshot(store, [{ accountId: CREW, name: 'Crew' }], '2026-11-23'),
    );
    expect(snapshot).toMatchObject({
      list: { version: 1, list: { id: listId } },
      people: [{ accountId: CREW, name: 'Crew' }],
    });
    expect(snapshot.events.map((e) => e.id)).toEqual([ev(1)]);
    expect(snapshot.stores).toEqual([]);
    expect(snapshot.frequent).toEqual([{ key: 'food:salz', name: 'Salz', count: 1 }]);
  });

  it('has planChanges 0 without a list and counts a changed plan (E10)', () => {
    expect(shoppingSnapshot(store, [], '2026-11-23').planChanges).toBe(0);
    createWeek();
    expect(shoppingSnapshot(store, [], '2026-11-23').planChanges).toBe(0);
    createPlanEntry(store, ctx, { date: '2026-11-24', mealId: 'abend', recipeId, persons: 4 });
    expect(shoppingSnapshot(store, [], '2026-11-23').planChanges).toBe(2);
  });

  it('counts purchases of the 365 days up to today only', () => {
    const listId = createWeek();
    send(event(1, listId, 'salz|-', 'bought'));
    expect(shoppingSnapshot(store, [], '2027-11-22').frequent).toHaveLength(1);
    expect(shoppingSnapshot(store, [], '2027-11-23').frequent).toEqual([]);
  });
});

// Tests removing an own line of the shopping list with its events, and undo of it (E15), setting its amount later (E17) and the amount of a plan line (E22) (ADR-013, ADR-043, ADR-075).
import { beforeEach, describe, expect, it } from 'vitest';
import type { DeviceEvent } from '../domain/contract/shopping.ts';
import type { Food, LineStatus, RecipeDraft } from '../domain/model/schema.ts';
import { lineState } from '../domain/model/shopping.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPlanEntry } from './plan.ts';
import { createProduct } from './products.ts';
import { createRecipe } from './recipes.ts';
import { sendShoppingEvents } from './shopping-events.ts';
import { addShoppingLine, removeShoppingLine, setShoppingLineAmount } from './shopping-lines.ts';
import { createShoppingList, getCurrentList, listEvents } from './shopping.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ev = (n: number): string => `00000000-0000-4000-8000-${String(900000 + n).padStart(12, '0')}`;
const CREW = id(999);
const WEEK = { from: '2026-11-23', to: '2026-11-29' };
const HEFE = 'name|hefe|-';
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
  ],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};

let store: DocumentStore;
let ctx: CommandContext;
let listId: string;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: CREW, now: '2026-11-23T10:00:00.000Z', newId: () => id((ids += 1)) };
  const foods = [
    food('spaghetti', 'Spaghetti', 'trockenware'),
    food('zwiebel', 'Zwiebel', 'gemuese'),
    food('zucker', 'Zucker', 'trockenware'),
  ];
  store.write(
    { command: 'food.seed', by: 'system', at: ctx.now },
    foods.map((f) => ({ type: 'put', kind: 'food', id: f.id, expectedVersion: null, data: f })),
  );
  const recipe = createRecipe(store, ctx, draft);
  const recipeId = recipe.ok ? recipe.value.id : '';
  createPlanEntry(store, ctx, { date: '2026-11-23', mealId: 'abend', recipeId, persons: 2 });
  const created = createShoppingList(store, ctx, WEEK);
  if (!created.ok) throw new Error(created.reason);
  listId = created.value.id;
  addShoppingLine(store, ctx, listId, { version: 1, name: 'Hefe' });
});

const event = (n: number, key: string, status: LineStatus): DeviceEvent => ({
  id: ev(n),
  listId,
  key,
  basedOn: null,
  status,
  at: `2026-11-23T11:0${String(n % 10)}:00.000Z`,
});
const send = (...events: DeviceEvent[]): void => {
  const result = sendShoppingEvents(store, ctx, events);
  if (!result.ok) throw new Error(result.reason);
};
const current = () => getCurrentList(store);
const keys = (): string[] => current()?.list.lines.map((line) => line.key) ?? [];
const eventKeys = (): string[] => listEvents(store, listId).map((entry) => entry.event.key);

describe('removeShoppingLine (E15)', () => {
  it('removes an own line with its events and keeps the rest', () => {
    send(event(1, HEFE, 'not-bought'), event(2, 'zwiebel|stueck', 'not-bought'));
    const version = current()?.version ?? 0;
    const result = removeShoppingLine(store, ctx, listId, { version, key: HEFE });
    expect(result).toMatchObject({ ok: true, value: { version: version + 1 } });
    expect(keys()).not.toContain(HEFE);
    expect(keys()).toEqual(expect.arrayContaining(['zwiebel|stueck', 'spaghetti|mass']));
    expect(eventKeys()).toEqual(['zwiebel|stueck']);
  });

  it('keeps a line from the plan', () => {
    expect(
      removeShoppingLine(store, ctx, listId, { version: 2, key: 'zwiebel|stueck' }),
    ).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ path: 'key', code: 'not-manual' }],
    });
  });

  it('keeps an own line that is bought', () => {
    send(event(1, HEFE, 'bought'));
    expect(removeShoppingLine(store, ctx, listId, { version: 2, key: HEFE })).toMatchObject({
      ok: false,
      findings: [{ path: 'key', code: 'line-done' }],
    });
  });

  it('answers unknown-line for an unknown key and not-found for another list', () => {
    expect(
      removeShoppingLine(store, ctx, listId, { version: 2, key: 'name|mehl|-' }),
    ).toMatchObject({ ok: false, findings: [{ path: 'key', code: 'unknown-line' }] });
    expect(removeShoppingLine(store, ctx, id(12345), { version: 2, key: HEFE })).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });

  it('answers conflict for an old version', () => {
    expect(removeShoppingLine(store, ctx, listId, { version: 1, key: HEFE })).toMatchObject({
      ok: false,
      reason: 'conflict',
      actualVersion: 2,
    });
    expect(keys()).toContain(HEFE);
  });

  it('undo brings line and event back', () => {
    send(event(1, HEFE, 'not-bought'));
    const result = removeShoppingLine(store, ctx, listId, { version: 2, key: HEFE });
    if (!result.ok) throw new Error(result.reason);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(keys()).toContain(HEFE);
    const events = listEvents(store, listId).map((entry) => entry.event);
    expect(lineState(events.filter((e) => e.key === HEFE)).status).toBe('not-bought');
  });
});

describe('addShoppingLine with a product (E16)', () => {
  const productId = (): string => {
    const created = createProduct(store, ctx, {
      name: 'Zwiebeln 1 kg',
      foodId: 'zwiebel',
      eans: [],
      pack: { amount: 1, unit: 'kg' },
    });
    if (!created.ok) throw new Error(created.reason);
    return created.value.id;
  };
  const lineOf = (name: string) => current()?.list.lines.find((line) => line.name === name);

  it('takes the packs from the amount', () => {
    const result = addShoppingLine(store, ctx, listId, {
      name: 'Gemüse',
      amount: 2,
      unit: 'kg',
      productId: productId(),
    });
    expect(result.ok).toBe(true);
    expect(lineOf('Gemüse')).toMatchObject({ amount: 2, unit: 'kg', packs: 2 });
  });

  it('takes one pack without an amount', () => {
    addShoppingLine(store, ctx, listId, { name: 'Gemüse', productId: productId() });
    expect(lineOf('Gemüse')?.packs).toBe(1);
  });
});

describe('setShoppingLineAmount (E17)', () => {
  const lineOf = (name: string) => current()?.list.lines.find((line) => line.name === name);
  const versionNow = (): number => current()?.version ?? 0;

  it('sets an amount on an own line; the key follows the unit', () => {
    addShoppingLine(store, ctx, listId, { version: versionNow(), name: 'Zucker' });
    const version = versionNow();
    const result = setShoppingLineAmount(store, ctx, listId, {
      version,
      key: 'zucker|-',
      amount: 1,
      unit: 'kg',
    });
    expect(result).toMatchObject({ ok: true, value: { version: version + 1 } });
    expect(lineOf('Zucker')).toMatchObject({ key: 'zucker|mass', amount: 1, unit: 'kg' });
  });

  it('moves a free line to the new key and drops the event of the old key', () => {
    send(event(1, HEFE, 'not-bought'), { ...event(2, HEFE, 'planned'), basedOn: ev(1) });
    const result = setShoppingLineAmount(store, ctx, listId, {
      version: versionNow(),
      key: HEFE,
      amount: 2,
      unit: 'dose',
    });
    expect(result.ok).toBe(true);
    expect(lineOf('Hefe')).toMatchObject({ key: 'name|hefe|dose', amount: 2, unit: 'dose' });
    expect(eventKeys()).not.toContain(HEFE);
  });

  it('removes the amount with null', () => {
    addShoppingLine(store, ctx, listId, {
      version: versionNow(),
      name: 'Zucker',
      amount: 500,
      unit: 'g',
    });
    const result = setShoppingLineAmount(store, ctx, listId, {
      version: versionNow(),
      key: 'zucker|mass',
      amount: null,
      unit: null,
    });
    expect(result.ok).toBe(true);
    const line = lineOf('Zucker');
    expect(line?.key).toBe('zucker|-');
    expect(line).not.toHaveProperty('amount');
    expect(line).not.toHaveProperty('unit');
  });

  it('takes the packs of the product from the amount', () => {
    const created = createProduct(store, ctx, {
      name: 'Zucker 500 g',
      foodId: 'zucker',
      eans: [],
      pack: { amount: 500, unit: 'g' },
    });
    if (!created.ok) throw new Error(created.reason);
    addShoppingLine(store, ctx, listId, { name: 'Zucker', productId: created.value.id });
    const result = setShoppingLineAmount(store, ctx, listId, {
      version: versionNow(),
      key: 'zucker|-',
      amount: 1,
      unit: 'kg',
    });
    expect(result.ok).toBe(true);
    expect(lineOf('Zucker')).toMatchObject({ amount: 1, unit: 'kg', packs: 2 });
  });

  it('refuses done lines, duplicate keys and a unit without amount', () => {
    const set = (key: string, amount: number | null, unit: 'g' | 'kg' | null) =>
      setShoppingLineAmount(store, ctx, listId, { version: versionNow(), key, amount, unit });
    addShoppingLine(store, ctx, listId, { version: versionNow(), name: 'Hefe', unit: 'g' });
    expect(set(HEFE, 2, 'g')).toMatchObject({
      findings: [{ path: 'amount', code: 'duplicate-line' }],
    });
    expect(set(HEFE, null, 'g')).toMatchObject({
      findings: [{ path: 'amount', code: 'unit-without-amount' }],
    });
    send(event(3, HEFE, 'not-bought'));
    expect(set(HEFE, 1, 'kg').ok).toBe(true);
    send({ ...event(4, 'name|hefe|kg', 'bought'), basedOn: null });
    expect(set('name|hefe|kg', 2, 'kg')).toMatchObject({
      findings: [{ path: 'key', code: 'line-done' }],
    });
  });
});

describe('setShoppingLineAmount (E22)', () => {
  const lineOf = (name: string) => current()?.list.lines.find((line) => line.name === name);
  const versionNow = (): number => current()?.version ?? 0;
  const set = (key: string, amount: number | null, unit: 'stueck' | 'kg' | 'dose' | null) =>
    setShoppingLineAmount(store, ctx, listId, { version: versionNow(), key, amount, unit });

  it('sets an amount on a plan line; key and events stay, the plan amount is remembered', () => {
    const before = lineOf('Zwiebel');
    send(event(1, 'zwiebel|stueck', 'not-bought'));
    expect(set('zwiebel|stueck', 5, 'stueck').ok).toBe(true);
    expect(lineOf('Zwiebel')).toMatchObject({
      key: 'zwiebel|stueck',
      amount: 5,
      unit: 'stueck',
      planAmount: { amount: before?.amount, unit: 'stueck' },
    });
    expect(eventKeys()).toContain('zwiebel|stueck');
  });

  it('back to the plan amount drops planAmount', () => {
    const before = lineOf('Zwiebel');
    set('zwiebel|stueck', 5, 'stueck');
    set('zwiebel|stueck', before?.amount ?? 0, 'stueck');
    expect(lineOf('Zwiebel')).not.toHaveProperty('planAmount');
  });

  it('another unit keeps the key', () => {
    set('zwiebel|stueck', 1, 'kg');
    expect(lineOf('Zwiebel')).toMatchObject({ key: 'zwiebel|stueck', amount: 1, unit: 'kg' });
  });

  it('refuses a bought plan line', () => {
    send(event(2, 'zwiebel|stueck', 'bought'));
    expect(set('zwiebel|stueck', 5, 'stueck')).toMatchObject({
      findings: [{ path: 'key', code: 'line-done' }],
    });
  });

  it('an own line stays without planAmount', () => {
    set(HEFE, 2, 'dose');
    expect(lineOf('Hefe')).not.toHaveProperty('planAmount');
  });
});

// Tests the lookup at Open Food Facts on an in-memory store with an invented lookup: switch, preview with food
// suggestion, apply only the ticked fields with restating counted stock, undo (ADR-027, ADR-048).
import { beforeEach, describe, expect, it } from 'vitest';
import type { Food } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import type { FactsResult, OffResult } from '../importers/off/lookup.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { seedFoods } from './foods.ts';
import { createPantryItem, listPantry } from './pantry.ts';
import { applyLookup, lookupByCode, previewLookup, type OffLookup } from './product-lookup.ts';
import { createProduct, getProduct } from './products.ts';
import { getSettings, SETTINGS_ID } from './settings.ts';
import { undoTx } from './undo.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CREW = ID(900);
const food = (id: string, name: string, extra: Partial<Food> = {}): Food => ({
  id,
  name,
  synonyms: [],
  aisle: 'trockenware',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
  ...extra,
});
const FOUND: OffResult = {
  ok: true,
  name: 'Hartweizen-Spaghetti',
  brand: 'Testmühle',
  quantity: '500 g',
  categories: ['Pflanzliche Lebensmittel', 'Teigwaren', 'Trockene Nudeln'],
};

let store: DocumentStore;
let ctx: CommandContext;
let n: number;
let asked: string[];
let productId: string;

const lookupWith =
  (result: FactsResult): OffLookup =>
  (code) => {
    asked.push(code);
    return Promise.resolve(result);
  };

function switchOff(on: boolean): void {
  const current = store.get('settings', SETTINGS_ID);
  store.write({ command: 'settings.update', by: CREW, at: ctx.now }, [
    {
      type: 'put',
      kind: 'settings',
      id: SETTINGS_ID,
      expectedVersion: current?.version ?? null,
      data: { ...getSettings(store), openFoodFacts: on },
    },
  ]);
}

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  n = 0;
  asked = [];
  ctx = { by: CREW, now: '2026-11-24T10:00:00.000Z', newId: () => ID((n += 1)) };
  seedFoods(store, ctx, [
    food('nudeln', 'Nudeln'),
    food('milch', 'Milch', { aisle: 'kuehlregal' }),
  ]);
  const created = createProduct(
    store,
    ctx,
    { name: '4006381333931', eans: ['4006381333931'] },
    199,
  );
  if (!created.ok) throw new Error('setup');
  productId = created.value.id;
  switchOff(true);
});

describe('previewLookup', () => {
  it('refuses without the switch and asks nobody', async () => {
    switchOff(false);
    expect(await previewLookup({ store, lookup: lookupWith(FOUND) }, productId)).toEqual({
      ok: false,
      reason: 'off-disabled',
    });
    expect(asked).toEqual([]);
  });

  it('shows name, brand, quantity, pack and a food from the most specific category', async () => {
    const result = await previewLookup({ store, lookup: lookupWith(FOUND) }, productId);
    expect(result).toEqual({
      ok: true,
      value: {
        code: '4006381333931',
        name: 'Hartweizen-Spaghetti',
        brand: 'Testmühle',
        quantity: '500 g',
        pack: { amount: 500, unit: 'g' },
        foodId: 'nudeln',
        via: 'rule',
      },
    });
    expect(asked).toEqual(['4006381333931']);
  });

  it('prefers a learned spelling of the name and gives null without a match', async () => {
    seedFoods(store, ctx, [food('pasta', 'Pasta', { learned: ['hartweizen-spaghetti'] })]);
    const learned = await previewLookup({ store, lookup: lookupWith(FOUND) }, productId);
    expect(learned).toMatchObject({ ok: true, value: { foodId: 'pasta', via: 'learned' } });
    const none = await previewLookup(
      { store, lookup: lookupWith({ ok: true, name: 'Etwas', categories: ['Unbekanntes'] }) },
      productId,
    );
    expect(none).toEqual({
      ok: true,
      value: { code: '4006381333931', name: 'Etwas', foodId: null },
    });
  });

  it('passes failures of the lookup on and needs a product with a code', async () => {
    expect(
      await previewLookup(
        { store, lookup: lookupWith({ ok: false, reason: 'not-found' }) },
        productId,
      ),
    ).toEqual({ ok: false, reason: 'unknown-code' });
    for (const reason of ['timeout', 'slow-down'] as const) {
      expect(
        await previewLookup({ store, lookup: lookupWith({ ok: false, reason }) }, productId),
      ).toEqual({ ok: false, reason });
    }
    const bare = createProduct(store, ctx, { name: 'Ohne Code' });
    if (!bare.ok) throw new Error('setup');
    expect(await previewLookup({ store, lookup: lookupWith(FOUND) }, bare.value.id)).toEqual({
      ok: false,
      reason: 'no-code',
    });
    expect(await previewLookup({ store, lookup: lookupWith(FOUND) }, ID(77))).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });
});

describe('lookupByCode', () => {
  it('refuses without the switch and asks nobody', async () => {
    switchOff(false);
    expect(await lookupByCode({ store, lookup: lookupWith(FOUND) }, '4006381333931')).toEqual({
      ok: false,
      reason: 'off-disabled',
    });
    expect(asked).toEqual([]);
  });

  it('shows code, name, pack and food of a known code, without a stored product', async () => {
    expect(await lookupByCode({ store, lookup: lookupWith(FOUND) }, '4008400402222')).toEqual({
      ok: true,
      value: {
        code: '4008400402222',
        name: 'Hartweizen-Spaghetti',
        brand: 'Testmühle',
        quantity: '500 g',
        pack: { amount: 500, unit: 'g' },
        foodId: 'nudeln',
        via: 'rule',
      },
    });
    expect(asked).toEqual(['4008400402222']);
  });

  it('passes on which service knew the code, and leaves it out when there is none (V15)', async () => {
    const found = await lookupByCode(
      { store, lookup: lookupWith({ ...FOUND, source: 'obf' }) },
      '4008400402222',
    );
    expect(found.ok && found.value.source).toBe('obf');
    const plain = await lookupByCode({ store, lookup: lookupWith(FOUND) }, '4008400402222');
    expect(plain.ok && 'source' in plain.value).toBe(false);
  });

  it('tells an unknown code', async () => {
    expect(
      await lookupByCode(
        { store, lookup: lookupWith({ ok: false, reason: 'not-found' }) },
        '4008400402222',
      ),
    ).toEqual({ ok: false, reason: 'unknown-code' });
  });
});

describe('applyLookup', () => {
  it('refuses without the switch', () => {
    switchOff(false);
    expect(applyLookup(store, ctx, productId, { version: 1, name: 'Spaghetti' })).toEqual({
      ok: false,
      reason: 'off-disabled',
    });
  });

  it('changes only the ticked fields, notes the lookup, and undo brings the product back', () => {
    const before = getProduct(store, productId);
    const result = applyLookup(store, ctx, productId, {
      version: 1,
      name: 'Hartweizen-Spaghetti',
      foodId: 'nudeln',
    });
    expect(result).toMatchObject({ ok: true, value: { id: productId, version: 2 } });
    const after = getProduct(store, productId)?.product;
    expect(after).toEqual({
      ...before?.product,
      name: 'Hartweizen-Spaghetti',
      foodId: 'nudeln',
      lookup: { at: '2026-11-24T10:00:00.000Z', source: 'off' },
    });
    expect(after?.pack).toBeUndefined();
    if (!result.ok) throw new Error('apply');
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(getProduct(store, productId)?.product).toEqual(before?.product);
  });

  it('refuses an unknown food and a stale version', () => {
    expect(applyLookup(store, ctx, productId, { version: 1, foodId: 'gibtsnicht' })).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'foodId', code: 'unknown-food' }],
    });
    expect(
      applyLookup(store, ctx, productId, { version: 7, pack: { amount: 1, unit: 'kg' } }),
    ).toEqual({ ok: false, reason: 'conflict', actualVersion: 1 });
  });

  it('restates counted stock with a ticked pack, not without (ADR-048)', () => {
    const created = createPantryItem(store, ctx, {
      name: 'Spaghetti',
      productId,
      amount: 3,
      unit: 'packung',
      locationId: 'vorratsschrank',
      staple: false,
    });
    if (!created.ok) throw new Error('setup');
    const stock = () => listPantry(store).items.map(({ item }) => [item.amount, item.unit]);
    expect(applyLookup(store, ctx, productId, { version: 1, name: 'Spaghetti' }).ok).toBe(true);
    expect(stock()).toEqual([[3, 'packung']]);
    const result = applyLookup(store, ctx, productId, {
      version: 2,
      pack: { amount: 500, unit: 'g' },
    });
    if (!result.ok) throw new Error('apply');
    expect(stock()).toEqual([[1500, 'g']]);
    expect(store.changesOfTx(result.value.tx)).toHaveLength(2);
  });
});

// Tests foods in the database on an in-memory store: seeding, listing, update, reset, undo, learned spellings, minimum stock and own location (ADR-022, ADR-031, ADR-053).
import { beforeEach, describe, expect, it } from 'vitest';
import { demoRecipes } from '../domain/model/demo.ts';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import { previousDefaults } from '../domain/foods/catalog/previous.ts';
import type { Food } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import {
  createFood,
  defaultFood,
  deleteFood,
  forgetLearned,
  isCatalogFood,
  getFood,
  learnFoodVariants,
  listFoods,
  MAX_LEARNED,
  resetFood,
  seedFoods,
  updateDefaultFoods,
  updateFood,
} from './foods.ts';
import { createStore, getStore, updateStore } from './stores.ts';
import { undoTx } from './undo.ts';

const food = (id: string, name: string, extra: Partial<Food> = {}): Food => ({
  id,
  name,
  synonyms: [],
  aisle: 'obst',
  season: [8, 9],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
  ...extra,
});
const defaults: readonly Food[] = [
  food('zwiebel', 'Zwiebel'),
  food('apfel', 'Apfel'),
  food('baerlauch', 'Bärlauch'),
];

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  ctx = { by: 'crew', now: '2026-11-19T10:00:00.000Z', newId: () => 'unused' };
});

describe('seedFoods and listFoods', () => {
  it('adds all in one transaction, sorted by name, and a second call writes nothing', () => {
    const first = seedFoods(store, ctx, defaults);
    expect(first.count).toBe(3);
    expect(first.tx).not.toBeNull();
    const { foods, invalid } = listFoods(store);
    expect(foods.map((entry) => entry.food.name)).toEqual(['Apfel', 'Bärlauch', 'Zwiebel']);
    expect(foods.every((entry) => entry.version === 1)).toBe(true);
    expect(invalid).toBe(0);
    const seq = store.lastSeq();
    expect(seedFoods(store, ctx, defaults)).toEqual({ count: 0, skipped: [], tx: null });
    expect(store.lastSeq()).toBe(seq);
  });

  it('keeps a changed food and adds only new ones of a later version', () => {
    seedFoods(store, ctx, defaults);
    const changed = food('apfel', 'Apfel', { season: [8, 9, 10, 11], available: [8, 9, 10, 11] });
    expect(updateFood(store, ctx, 'apfel', 1, changed).ok).toBe(true);
    const later = [
      food('apfel', 'Apfel', { aisle: 'gemuese' }),
      food('birne', 'Birne'),
      ...defaults,
    ];
    expect(seedFoods(store, ctx, later).count).toBe(1);
    expect(getFood(store, 'apfel')?.food).toEqual(changed);
    expect(getFood(store, 'birne')).toBeDefined();
  });

  it('skips a default whose spelling belongs to another stored food', () => {
    store.write({ command: 'test.own', by: 'crew', at: ctx.now }, [
      {
        type: 'put',
        kind: 'food',
        id: 'eigen',
        expectedVersion: null,
        data: food('eigen', 'Eigen', { synonyms: ['linsenchips'] }),
      },
    ]);
    const result = seedFoods(store, ctx, [food('linsenchips', 'Linsenchips')]);
    expect(result).toEqual({ count: 0, skipped: ['linsenchips'], tx: null });
    expect(getFood(store, 'linsenchips')).toBeUndefined();
  });

  it('seeds the whole real catalog', () => {
    expect(seedFoods(store, ctx).count).toBe(foodCatalog.length);
  });

  it('counts an invalid document as present and as invalid', () => {
    store.write({ command: 'test.break', by: 'crew', at: ctx.now }, [
      { type: 'put', kind: 'food', id: 'apfel', expectedVersion: null, data: { kaputt: true } },
    ]);
    expect(seedFoods(store, ctx, defaults).count).toBe(2);
    const { foods, invalid } = listFoods(store);
    expect(invalid).toBe(1);
    expect(foods.map((entry) => entry.food.id)).toEqual(['baerlauch', 'zwiebel']);
    expect(getFood(store, 'apfel')).toBeUndefined();
  });
});

describe('updateDefaultFoods', () => {
  const old = food('chips', 'Chips', { aisle: 'suesses', season: [] });
  const current = food('chips', 'Kartoffelchips', {
    aisle: 'snacks',
    season: [],
    synonyms: ['chips'],
  });
  const put = (data: Food): void => {
    store.write({ command: 'test.put', by: 'crew', at: ctx.now }, [
      { type: 'put', kind: 'food', id: 'chips', expectedVersion: null, data },
    ]);
  };

  it('replaces an earlier default and keeps the learned spellings', () => {
    put({ ...old, learned: ['salzige chips'] });
    expect(updateDefaultFoods(store, ctx, [old], [current])).toMatchObject({ count: 1 });
    expect(getFood(store, 'chips')?.food).toEqual({ ...current, learned: ['salzige chips'] });
  });

  it('keeps minimum stock and own location when it replaces a default (V10)', () => {
    put({ ...old, keep: { min: 2, unit: 'packung' }, locationId: 'keller' });
    expect(updateDefaultFoods(store, ctx, [old], [current])).toMatchObject({ count: 1 });
    expect(getFood(store, 'chips')?.food).toEqual({
      ...current,
      keep: { min: 2, unit: 'packung' },
      locationId: 'keller',
    });
  });

  it('leaves a food the household changed', () => {
    const changed = { ...old, name: 'Knabberzeug' };
    put(changed);
    expect(updateDefaultFoods(store, ctx, [old], [current])).toEqual({ count: 0, tx: null });
    expect(getFood(store, 'chips')?.food).toEqual(changed);
  });

  it('writes nothing when the stored food is the default', () => {
    put(current);
    const seq = store.lastSeq();
    expect(updateDefaultFoods(store, ctx, [old], [current])).toEqual({ count: 0, tx: null });
    expect(store.lastSeq()).toBe(seq);
  });
});

describe('household articles of the catalog (D1)', () => {
  const oldOf = (id: string): Food => {
    const found = previousDefaults.find((f) => f.id === id && f.aisle === 'sonstiges');
    if (found === undefined) throw new Error(id);
    return found;
  };
  const put = (data: Food): void => {
    store.write({ command: 'test.put', by: 'crew', at: ctx.now }, [
      { type: 'put', kind: 'food', id: data.id, expectedVersion: null, data },
    ]);
  };

  it('turns a stored old default into a household article and keeps learned spellings', () => {
    put({ ...oldOf('toilettenpapier'), learned: ['klo-papier'] });
    expect(updateDefaultFoods(store, ctx)).toMatchObject({ count: 1 });
    expect(getFood(store, 'toilettenpapier')?.food).toMatchObject({
      household: true,
      aisle: 'haushalt',
      learned: ['klo-papier'],
    });
  });

  it('leaves a food the household changed', () => {
    const changed = { ...oldOf('toilettenpapier'), name: 'Klopapier extra' };
    put(changed);
    expect(updateDefaultFoods(store, ctx)).toEqual({ count: 0, tx: null });
    expect(getFood(store, 'toilettenpapier')?.food).toEqual(changed);
  });

  it('frees old spellings, so that seeding then adds the new articles', () => {
    put(oldOf('waschmittel'));
    updateDefaultFoods(store, ctx);
    const seeded = seedFoods(store, ctx);
    expect(seeded.skipped).toEqual([]);
    expect(getFood(store, 'waschpulver')?.food.household).toBe(true);
  });

  it('skips the new article while the old spelling is still stored', () => {
    put(oldOf('waschmittel'));
    expect(seedFoods(store, ctx).skipped).toContain('waschpulver');
  });
});

describe('updateFood', () => {
  beforeEach(() => {
    seedFoods(store, ctx, defaults);
  });

  it('writes a valid change as version 2 and conflicts on the old version', () => {
    const changed = food('apfel', 'Apfel', { season: [8, 9, 10, 11], available: [8, 9, 10, 11] });
    const done = updateFood(store, ctx, 'apfel', 1, changed);
    expect(done.ok && done.value.version).toBe(2);
    expect(updateFood(store, ctx, 'apfel', 1, changed)).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 2,
    });
  });

  it('answers not-found for an unknown id', () => {
    expect(updateFood(store, ctx, 'birne', 1, food('birne', 'Birne'))).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });

  it('refuses another id inside the food', () => {
    const result = updateFood(store, ctx, 'apfel', 1, food('birne', 'Birne'));
    expect(result).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'id', code: 'id-mismatch' }],
    });
  });

  it('refuses a season outside the availability', () => {
    const result = updateFood(
      store,
      ctx,
      'apfel',
      1,
      food('apfel', 'Apfel', { season: [3], available: [4] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok && result.reason === 'invalid') {
      expect(result.findings.map((finding) => finding.path)).toContain('season');
    }
  });

  it('takes a minimum stock and a known location, refuses an unknown one (V10)', () => {
    const kept = { ...food('apfel', 'Apfel'), keep: { min: 6, unit: 'stueck' as const } };
    const done = updateFood(store, ctx, 'apfel', 1, { ...kept, locationId: 'kuehlschrank' });
    expect(done.ok).toBe(true);
    expect(getFood(store, 'apfel')?.food).toMatchObject({
      keep: kept.keep,
      locationId: 'kuehlschrank',
    });
    expect(updateFood(store, ctx, 'apfel', 2, { ...kept, locationId: 'dachboden' })).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'locationId', code: 'unknown-location' }],
    });
  });

  it('refuses a minimum without unit', () => {
    const result = updateFood(store, ctx, 'apfel', 1, {
      ...food('apfel', 'Apfel'),
      keep: { min: 2 },
    });
    expect(result).toMatchObject({ ok: false, findings: [{ code: 'keep-min-unit' }] });
  });

  it('is undone by undoTx', () => {
    const changed = food('apfel', 'Apfel', { season: [8], available: [8] });
    const done = updateFood(store, ctx, 'apfel', 1, changed);
    if (!done.ok) throw new Error('update failed');
    expect(undoTx(store, ctx, done.value.tx).ok).toBe(true);
    expect(getFood(store, 'apfel')?.food).toEqual(defaults[1]);
  });
});

describe('defaultFood', () => {
  it('finds the default of a catalog food and nothing for an own one', () => {
    expect(defaultFood('apfel', defaults)).toEqual(defaults[1]);
    expect(defaultFood('eigen', defaults)).toBeUndefined();
    expect(defaultFood('spargel')?.name).toBe('Spargel');
  });
});

const ownNutrients = {
  kcal: 25,
  protein: 1.7,
  fat: 0.1,
  satFat: 0,
  carbs: 3.7,
  sugar: 2.6,
  fiber: 1.5,
  salt: 0.1,
};

describe('own nutrients (M16)', () => {
  beforeEach(() => {
    seedFoods(store, ctx, defaults);
  });

  it('updateFood stores nutrients and refuses a value out of range', () => {
    const done = updateFood(
      store,
      ctx,
      'apfel',
      1,
      food('apfel', 'Apfel', { nutrients: ownNutrients }),
    );
    expect(done.ok).toBe(true);
    expect(getFood(store, 'apfel')?.food.nutrients).toEqual(ownNutrients);
    const bad = updateFood(store, ctx, 'apfel', 2, {
      ...food('apfel', 'Apfel'),
      nutrients: { ...ownNutrients, fat: 120 },
    });
    expect(bad.ok).toBe(false);
  });

  it('resetFood removes them', () => {
    updateFood(store, ctx, 'apfel', 1, food('apfel', 'Apfel', { nutrients: ownNutrients }));
    const done = resetFood(store, ctx, 'apfel', 2, defaults);
    expect(done.ok).toBe(true);
    expect(getFood(store, 'apfel')?.food.nutrients).toBeUndefined();
  });
});

describe('resetFood', () => {
  beforeEach(() => {
    seedFoods(store, ctx, defaults);
  });

  it('writes the default back as version 3 after a change', () => {
    updateFood(store, ctx, 'apfel', 1, food('apfel', 'Apfel', { season: [8], available: [8] }));
    const done = resetFood(store, ctx, 'apfel', 2, defaults);
    expect(done.ok && done.value.version).toBe(3);
    expect(getFood(store, 'apfel')?.food).toEqual(defaults[1]);
  });

  it('keeps minimum stock and own location (V10)', () => {
    const own = { keep: {}, locationId: 'tiefkuehler' };
    updateFood(store, ctx, 'apfel', 1, {
      ...food('apfel', 'Apfel', { season: [8], available: [8] }),
      ...own,
    });
    const done = resetFood(store, ctx, 'apfel', 2, defaults);
    expect(done.ok).toBe(true);
    expect(getFood(store, 'apfel')?.food).toEqual({ ...defaults[1], ...own });
  });

  it('refuses an id that is not in the defaults', () => {
    store.write({ command: 'test.own', by: 'crew', at: ctx.now }, [
      {
        type: 'put',
        kind: 'food',
        id: 'eigen',
        expectedVersion: null,
        data: food('eigen', 'Eigen'),
      },
    ]);
    expect(resetFood(store, ctx, 'eigen', 1, defaults)).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'id', code: 'not-in-catalog' }],
    });
  });

  it('answers not-found when the food is not in the store', () => {
    expect(resetFood(store, ctx, 'birne', 1, [...defaults, food('birne', 'Birne')])).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });
});

describe('learnFoodVariants', () => {
  const learnedOf = (id: string) => getFood(store, id)?.food.learned;
  const apply = (corrections: { text: string; foodId: string }[]) => {
    const ops = learnFoodVariants(store, corrections);
    if (ops.length > 0) store.write({ command: 'test.learn', by: ctx.by, at: ctx.now }, ops);
    return ops;
  };

  beforeEach(() => {
    seedFoods(store, ctx, defaults);
  });

  it('appends the normalized text to the target and removes it from every other food', () => {
    apply([{ text: 'Wildzwiebel (frisch)', foodId: 'baerlauch' }]);
    expect(learnedOf('baerlauch')).toEqual(['wildzwiebel']);
    apply([{ text: 'Wildzwiebel', foodId: 'apfel' }]);
    expect(learnedOf('baerlauch')).toEqual([]);
    expect(learnedOf('apfel')).toEqual(['wildzwiebel']);
  });

  it('remembers nothing when the rule already finds the target', () => {
    expect(apply([{ text: 'rote Zwiebeln', foodId: 'zwiebel' }])).toEqual([]);
    expect(learnedOf('zwiebel')).toBeUndefined();
  });

  it('ignores unknown foods and empty texts', () => {
    expect(learnFoodVariants(store, [{ text: 'Kiwi', foodId: 'kiwi' }])).toEqual([]);
    expect(learnFoodVariants(store, [{ text: '123', foodId: 'apfel' }])).toEqual([]);
  });

  it('drops the oldest past 200', () => {
    const many = Array.from({ length: MAX_LEARNED }, (_, i) => ({
      text: `sorte ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`,
      foodId: 'apfel',
    }));
    apply(many);
    apply([{ text: 'Boskop', foodId: 'apfel' }]);
    const learned = learnedOf('apfel') ?? [];
    expect(learned).toHaveLength(MAX_LEARNED);
    expect(learned[0]).toBe('sorte ba');
    expect(learned.at(-1)).toBe('boskop');
  });

  it('is kept by resetFood', () => {
    apply([{ text: 'Boskop', foodId: 'apfel' }]);
    const version = getFood(store, 'apfel')?.version ?? 0;
    expect(resetFood(store, ctx, 'apfel', version, defaults).ok).toBe(true);
    expect(learnedOf('apfel')).toEqual(['boskop']);
  });
});

describe('own foods', () => {
  const own = (name: string, extra: Record<string, unknown> = {}) => ({
    food: { ...food('x', name), ...extra },
  });
  const demoRecipe = () => {
    const draft = demoRecipes[0];
    if (draft === undefined) throw new Error('no demo recipe');
    return {
      ...draft,
      id: '00000000-0000-4000-8000-000000000001',
      status: 'approved',
      ingredients: [{ name: 'Pesto', foodId: 'gruenkohl-pesto' }],
    };
  };

  beforeEach(() => {
    seedFoods(store, ctx);
  });

  it('creates with an id from the name, ignores a sent id, refuses a second time', () => {
    const done = createFood(store, ctx, own('Grünkohl-Pesto', { id: 'etwas-anderes' }));
    expect(done.ok && done.value).toMatchObject({ id: 'gruenkohl-pesto', version: 1 });
    expect(getFood(store, 'gruenkohl-pesto')?.food.name).toBe('Grünkohl-Pesto');
    expect(createFood(store, ctx, own('Grünkohl-Pesto'))).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'id', code: 'name-taken' }],
    });
  });

  it('refuses the name of a catalog food and a synonym of another food', () => {
    const result = createFood(store, ctx, own('Möhre'));
    expect(!result.ok && result.reason === 'invalid' && result.findings[0]?.code).toBe(
      'name-taken',
    );
    const synonym = foodCatalog.find((f) => f.synonyms.length > 0)?.synonyms[0] ?? '';
    expect(createFood(store, ctx, own(synonym)).ok).toBe(false);
  });

  it('refuses an invalid food', () => {
    expect(createFood(store, ctx, { food: 'nope' }).ok).toBe(false);
  });

  it('fills a household article with the household defaults and checks its aisle (P29)', () => {
    const done = createFood(
      store,
      ctx,
      own('Testseife', { household: true, aisle: 'drogerie', diet: 'meat', season: [8, 9] }),
    );
    expect(done.ok).toBe(true);
    expect(getFood(store, 'testseife')?.food).toMatchObject({
      household: true,
      aisle: 'drogerie',
      season: [],
      available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      diet: 'vegan',
    });
    expect(createFood(store, ctx, own('Testkerze', { household: true }))).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'aisle', code: 'household-aisle' }],
    });
  });

  it('deleteFood refuses a catalog food', () => {
    expect(isCatalogFood('apfel')).toBe(true);
    const result = deleteFood(store, ctx, 'apfel', 1);
    expect(!result.ok && result.reason === 'invalid' && result.findings[0]?.code).toBe(
      'catalog-food',
    );
  });

  it('deleteFood takes the food out of every store, so the store can still be saved (L3)', () => {
    const made = createFood(store, ctx, own('Grünkohl-Pesto'));
    if (!made.ok) throw new Error('food failed');
    const foodId = made.value.id;
    const storeCtx = { ...ctx, newId: () => '00000000-0000-4000-8000-000000000001' };
    const shop = createStore(store, storeCtx, { name: 'Aldi', foodIds: [foodId] });
    if (!shop.ok) throw new Error('store failed');
    expect(deleteFood(store, ctx, foodId, 1).ok).toBe(true);
    const entry = getStore(store, shop.value.id);
    expect(entry?.store.foodIds).toEqual([]);
    expect(updateStore(store, ctx, shop.value.id, entry?.version ?? 0, entry?.store).ok).toBe(true);
  });

  it('deleteFood refuses a food in use and deletes an unused one, undo brings it back', () => {
    createFood(store, ctx, own('Grünkohl-Pesto'));
    store.write({ command: 'test.recipe', by: ctx.by, at: ctx.now }, [
      {
        type: 'put',
        kind: 'recipe',
        id: '00000000-0000-4000-8000-000000000001',
        expectedVersion: null,
        data: demoRecipe(),
      },
    ]);
    const used = deleteFood(store, ctx, 'gruenkohl-pesto', 1);
    expect(!used.ok && used.reason === 'invalid' && used.findings[0]).toMatchObject({
      code: 'in-use',
      params: { recipes: 1, pantry: 0, products: 0 },
    });
    store.write({ command: 'test.recipe-delete', by: ctx.by, at: ctx.now }, [
      {
        type: 'delete',
        kind: 'recipe',
        id: '00000000-0000-4000-8000-000000000001',
        expectedVersion: 1,
      },
    ]);
    const done = deleteFood(store, ctx, 'gruenkohl-pesto', 1);
    if (!done.ok) throw new Error('delete failed');
    expect(getFood(store, 'gruenkohl-pesto')).toBeUndefined();
    expect(undoTx(store, ctx, done.value.tx).ok).toBe(true);
    expect(getFood(store, 'gruenkohl-pesto')).toBeDefined();
  });

  it('forgetLearned removes a learned text, unknown text is not-learned', () => {
    createFood(store, ctx, own('Grünkohl-Pesto', { learned: ['kohl pesto'] }));
    const done = forgetLearned(store, ctx, 'gruenkohl-pesto', 'Kohl Pesto', 1);
    expect(done.ok && done.value.version).toBe(2);
    expect(getFood(store, 'gruenkohl-pesto')?.food.learned).toEqual([]);
    const again = forgetLearned(store, ctx, 'gruenkohl-pesto', 'kohl pesto', 2);
    expect(!again.ok && again.reason === 'invalid' && again.findings[0]?.code).toBe('not-learned');
  });
});

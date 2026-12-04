// Tests „Gekocht“ and „Gekocht zurücknehmen“ against a real store: proposal, taking and booking back in one command, conflicts, undo, cooking without a plan entry, a bottle in the fill of its product (ADR-011, ADR-045, ADR-048).
import { beforeEach, describe, expect, it } from 'vitest';
import {
  cookingPreviewResponse,
  recipeCookingPreviewResponse,
} from '../domain/contract/cooking.ts';
import {
  planEntrySchema,
  type Food,
  type PlanEntry,
  type RecipeDraft,
} from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import {
  cookNow,
  markCooked,
  markUncooked,
  previewCooking,
  previewRecipeCooking,
} from './cooking.ts';
import { createPantryItem, listPantry, updatePantryItem } from './pantry.ts';
import { createProduct } from './products.ts';
import { createPlanEntry, updatePlanEntry } from './plan.ts';
import { createRecipe } from './recipes.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const spaghetti: Food = {
  id: 'spaghetti',
  name: 'Spaghetti',
  synonyms: [],
  aisle: 'trockenware',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
};
const draft: RecipeDraft = {
  title: 'Spaghetti',
  basis: { kind: 'person' },
  ingredients: [{ amount: 100, unit: 'g', name: 'Spaghetti', foodId: 'spaghetti' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};

let store: DocumentStore;
let ctx: CommandContext;
let entryId: string;
let recipeId: string;
let early: string;
let late: string;

const created = (result: { ok: boolean; value?: { id: string } }): string => {
  if (!result.ok || result.value === undefined) throw new Error('not created');
  return result.value.id;
};

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-23T10:00:00.000Z', newId: () => id((ids += 1)) };
  store.write({ command: 'food.seed', by: 'system', at: ctx.now }, [
    { type: 'put', kind: 'food', id: 'spaghetti', expectedVersion: null, data: spaghetti },
  ]);
  recipeId = created(createRecipe(store, ctx, draft));
  entryId = created(
    createPlanEntry(store, ctx, { date: '2026-11-23', mealId: 'abend', recipeId, persons: 4 }),
  );
  const item = (amount: number, bestBefore?: string) =>
    created(
      createPantryItem(store, ctx, {
        name: 'Spaghetti',
        foodId: 'spaghetti',
        amount,
        unit: 'g',
        locationId: 'vorratsschrank',
        staple: false,
        ...(bestBefore === undefined ? {} : { bestBefore }),
      }),
    );
  early = item(250, '2026-11-22');
  late = item(500);
});

const amountOf = (itemId: string): unknown =>
  (store.get('pantry-item', itemId)?.data as { amount?: number } | undefined)?.amount;

describe('previewCooking', () => {
  it('proposes the earliest best-before first and fits the answer schema', () => {
    const preview = previewCooking(store, entryId);
    expect(
      cookingPreviewResponse.parse(preview).lines.map((l) => [l.pantryItemId, l.take]),
    ).toEqual([
      [early, 250],
      [late, 150],
    ]);
    expect(previewCooking(store, id(999))).toBeUndefined();
  });

  it('proposes only for the ticked ingredients', () => {
    expect(previewCooking(store, entryId, new Set([0]))?.lines).toHaveLength(2);
    expect(previewCooking(store, entryId, new Set())).toMatchObject({ lines: [], unmatched: [] });
  });
});

describe('previewRecipeCooking', () => {
  it('proposes for a recipe that is not on the plan and fits the answer schema', () => {
    const preview = previewRecipeCooking(store, recipeId, { persons: 4 });
    expect(
      recipeCookingPreviewResponse.parse(preview).lines.map((l) => [l.pantryItemId, l.take]),
    ).toEqual([
      [early, 250],
      [late, 150],
    ]);
    expect(previewRecipeCooking(store, recipeId, { persons: 1, only: new Set() })).toEqual({
      lines: [],
      unmatched: [],
    });
    expect(previewRecipeCooking(store, id(999), { persons: 1 })).toBeUndefined();
  });
});

describe('markCooked', () => {
  it('marks the entry, takes the confirmed amounts and deletes an empty item, in one command', () => {
    const result = markCooked(store, ctx, entryId, {
      version: 1,
      takes: [
        { pantryItemId: early, take: 250 },
        { pantryItemId: late, take: 100 },
      ],
    });
    expect(result.ok).toBe(true);
    expect((store.get('plan-entry', entryId)?.data as { cooked: boolean }).cooked).toBe(true);
    expect(store.get('pantry-item', early)).toBeUndefined();
    expect(amountOf(late)).toBe(400);
  });

  it('answers conflict when the entry is already cooked', () => {
    expect(markCooked(store, ctx, entryId, { version: 1, takes: [] }).ok).toBe(true);
    expect(markCooked(store, ctx, entryId, { version: 2, takes: [] })).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 2,
    });
    expect(previewCooking(store, entryId)?.cooked).toBe(true);
  });

  it('refuses an unknown pantry item and writes nothing', () => {
    const seq = store.lastSeq();
    const result = markCooked(store, ctx, entryId, {
      version: 1,
      takes: [{ pantryItemId: id(999), take: 1 }],
    });
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
    expect(store.lastSeq()).toBe(seq);
  });

  it('undo brings back the entry and every item', () => {
    const result = markCooked(store, ctx, entryId, {
      version: 1,
      takes: [
        { pantryItemId: early, take: 250 },
        { pantryItemId: late, take: 150 },
      ],
    });
    if (!result.ok) throw new Error(result.reason);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect((store.get('plan-entry', entryId)?.data as { cooked: boolean }).cooked).toBe(false);
    expect([amountOf(early), amountOf(late)]).toEqual([250, 500]);
  });
});

const entryNow = (): { entry: PlanEntry; version: number } => {
  const doc = store.get('plan-entry', entryId);
  return { entry: planEntrySchema.parse(doc?.data), version: doc?.version ?? 0 };
};
const cook = (): number => {
  const result = markCooked(store, ctx, entryId, {
    version: 1,
    takes: [
      { pantryItemId: early, take: 250 },
      { pantryItemId: late, take: 150 },
    ],
  });
  if (!result.ok) throw new Error(result.reason);
  return result.value.version;
};
const uncook = (version: number) => markUncooked(store, ctx, entryId, { version });
/** Changes the late item; returns nothing, throws if refused. */
const changeLate = (change: { amount: number; unit: string }): void => {
  const doc = store.get('pantry-item', late);
  const data = doc?.data as Record<string, unknown>;
  const result = updatePantryItem(store, ctx, late, doc?.version ?? 0, { ...data, ...change });
  if (!result.ok) throw new Error(result.reason);
};

describe('cookLog and markUncooked', () => {
  it('(a) remembers the takes and books them back, a deleted item with its id', () => {
    const version = cook();
    expect(entryNow().entry.cookLog?.takes.map((t) => [t.item.id, t.take, t.item.amount])).toEqual([
      [early, 250, 250],
      [late, 150, 500],
    ]);
    expect(store.get('pantry-item', early)).toBeUndefined();
    expect(uncook(version).ok).toBe(true);
    expect([amountOf(early), amountOf(late)]).toEqual([250, 500]);
    expect(entryNow().entry.cooked).toBe(false);
    expect(entryNow().entry.cookLog).toBeUndefined();
  });

  it('(b) adds to the amount as it is now', () => {
    const version = cook();
    changeLate({ amount: 100, unit: 'g' });
    expect(uncook(version).ok).toBe(true);
    expect(amountOf(late)).toBe(250);
  });

  it('(c) leaves an item of another family and books back as a new item', () => {
    const version = cook();
    changeLate({ amount: 2, unit: 'stueck' });
    expect(uncook(version).ok).toBe(true);
    expect(amountOf(late)).toBe(2);
    const items = listPantry(store).items.map((e) => e.item);
    expect(items).toHaveLength(3);
    expect(items.find((i) => ![early, late].includes(i.id))).toMatchObject({
      name: 'Spaghetti',
      amount: 150,
      unit: 'g',
    });
  });

  it('(d) answers conflict the second time', () => {
    const version = cook();
    const first = uncook(version);
    if (!first.ok) throw new Error(first.reason);
    expect(uncook(first.value.version)).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: first.value.version,
    });
  });

  it('(e) only unmarks an entry cooked before E4', () => {
    const { entry, version } = entryNow();
    store.write({ command: 'test', by: 'test', at: ctx.now }, [
      {
        type: 'put',
        kind: 'plan-entry',
        id: entryId,
        expectedVersion: version,
        data: { ...entry, cooked: true },
      },
    ]);
    const seq = store.lastSeq();
    expect(uncook(version + 1).ok).toBe(true);
    expect(store.lastSeq()).toBe(seq + 1);
    expect(entryNow().entry.cooked).toBe(false);
    expect([amountOf(early), amountOf(late)]).toEqual([250, 500]);
  });

  it('(f) marks with no takes and an empty log', () => {
    expect(markCooked(store, ctx, entryId, { version: 1, takes: [] }).ok).toBe(true);
    expect(entryNow().entry).toMatchObject({ cooked: true, cookLog: { takes: [] } });
  });

  it('(g) keeps the log when the entry is edited, and ignores a sent one', () => {
    const version = cook();
    const { entry } = entryNow();
    const result = updatePlanEntry(store, ctx, entryId, version, {
      ...entry,
      persons: 2,
      cookLog: { takes: [] },
    });
    expect(result.ok).toBe(true);
    expect(entryNow().entry.persons).toBe(2);
    expect(entryNow().entry.cookLog?.takes).toHaveLength(2);
  });

  it('(h) undo of the uncook brings back the cooked state', () => {
    const version = cook();
    const result = uncook(version);
    if (!result.ok) throw new Error(result.reason);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(entryNow().entry.cooked).toBe(true);
    expect(entryNow().entry.cookLog?.takes).toHaveLength(2);
    expect(store.get('pantry-item', early)).toBeUndefined();
    expect(amountOf(late)).toBe(350);
  });
});

describe('cookNow', () => {
  let butter: string;
  beforeEach(() => {
    butter = created(
      createPantryItem(store, ctx, {
        name: 'Butter',
        amount: 500,
        unit: 'g',
        locationId: 'kuehlschrank',
        staple: false,
      }),
    );
  });
  const cookIt = (
    extra: {
      takes?: { pantryItemId: string; take: number }[];
      mealId?: string;
      leftoverPortions?: number;
    } = {},
  ) =>
    cookNow(store, ctx, recipeId, {
      date: '2026-11-23',
      mealId: 'abend',
      persons: 2,
      takes: [{ pantryItemId: butter, take: 100 }],
      ...extra,
    });
  const entryOf = (newId: string): PlanEntry =>
    planEntrySchema.parse(store.get('plan-entry', newId)?.data);

  it('creates a cooked entry and takes the amounts in one write', () => {
    const seq = store.lastSeq();
    const result = cookIt();
    if (!result.ok) throw new Error(result.reason);
    expect(store.lastSeq()).toBe(seq + 2); // the entry and the butter
    expect(new Set(store.changesSince(seq, 10).map((change) => change.tx))).toEqual(
      new Set([result.value.tx]),
    );
    expect(entryOf(result.value.id)).toMatchObject({
      date: '2026-11-23',
      mealId: 'abend',
      recipeId,
      persons: 2,
      cooked: true,
      origin: 'manual',
    });
    expect(entryOf(result.value.id).cookLog?.takes).toHaveLength(1);
    expect(amountOf(butter)).toBe(400);
  });

  it('books back with markUncooked', () => {
    const result = cookIt();
    if (!result.ok) throw new Error(result.reason);
    const back = markUncooked(store, ctx, result.value.id, { version: result.value.version });
    expect(back.ok).toBe(true);
    expect(amountOf(butter)).toBe(500);
    expect(entryOf(result.value.id).cooked).toBe(false);
  });

  it('undo removes the entry and brings back the item', () => {
    const result = cookIt();
    if (!result.ok) throw new Error(result.reason);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(store.get('plan-entry', result.value.id)).toBeUndefined();
    expect(amountOf(butter)).toBe(500);
  });

  it('refuses an unknown meal, recipe or a multiple without fixed basis', () => {
    expect(cookIt({ mealId: 'brunch' })).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ path: 'mealId', code: 'unknown-meal' }],
    });
    expect(
      cookNow(store, ctx, id(999), { date: '2026-11-23', mealId: 'abend', persons: 2, takes: [] }),
    ).toEqual({ ok: false, reason: 'not-found' });
    expect(
      cookNow(store, ctx, recipeId, {
        date: '2026-11-23',
        mealId: 'abend',
        persons: 2,
        multiple: 2,
        takes: [],
      }),
    ).toMatchObject({ ok: false, reason: 'invalid', findings: [{ path: 'multiple' }] });
  });

  it('marks without takes and leaves the pantry', () => {
    const result = cookIt({ takes: [] });
    if (!result.ok) throw new Error(result.reason);
    expect(entryOf(result.value.id).cooked).toBe(true);
    expect(amountOf(butter)).toBe(500);
  });

  it('keeps a leftover', () => {
    const result = cookIt({ leftoverPortions: 2 });
    if (!result.ok) throw new Error(result.reason);
    const leftoverId = entryOf(result.value.id).cookLog?.leftoverItemId;
    expect(leftoverId).toBeDefined();
    expect(store.get('pantry-item', leftoverId ?? '')?.data).toMatchObject({
      leftover: { recipeId, portions: 2 },
    });
  });
});

describe('cooking with the fill of a product', () => {
  it('takes 750 ml for one bottle, and undo brings back 1500 ml', () => {
    store.write({ command: 'food.seed', by: 'system', at: ctx.now }, [
      {
        type: 'put',
        kind: 'food',
        id: 'testwein',
        expectedVersion: null,
        data: { ...spaghetti, id: 'testwein', name: 'Testwein', aisle: 'getraenke' },
      },
    ]);
    created(
      createProduct(store, ctx, {
        name: 'Testwein',
        foodId: 'testwein',
        eans: [],
        packUnit: 'flasche',
        pack: { amount: 750, unit: 'ml' },
      }),
    );
    const wine = created(
      createPantryItem(store, ctx, {
        name: 'Testwein',
        foodId: 'testwein',
        amount: 1500,
        unit: 'ml',
        locationId: 'vorratsschrank',
        staple: false,
      }),
    );
    const risotto = created(
      createRecipe(store, ctx, {
        ...draft,
        title: 'Testrisotto',
        basis: { kind: 'fixed', amount: 1, unit: 'Topf' },
        ingredients: [{ amount: 1, unit: 'flasche', name: 'Weißwein', foodId: 'testwein' }],
      }),
    );
    const preview = previewRecipeCooking(store, risotto, { persons: 2, multiple: 1 });
    expect(preview?.lines).toEqual([
      expect.objectContaining({ amount: 750, unit: 'ml', pantryItemId: wine, take: 750 }),
    ]);
    const result = cookNow(store, ctx, risotto, {
      date: '2026-11-23',
      mealId: 'abend',
      persons: 2,
      multiple: 1,
      takes: [{ pantryItemId: wine, take: 750 }],
    });
    if (!result.ok) throw new Error(result.reason);
    expect(amountOf(wine)).toBe(750);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(amountOf(wine)).toBe(1500);
  });
});

describe('„Gegessen“ for a leftover on the plan', () => {
  const leftoverId = id(900);
  const leftover = (portions: number) => ({
    id: leftoverId,
    name: 'Rest von Spaghetti',
    locationId: 'kuehlschrank',
    bestBefore: '2026-11-25',
    staple: false,
    leftover: { recipeId, portions },
  });
  const portionsOf = (): unknown =>
    (store.get('pantry-item', leftoverId)?.data as { leftover?: { portions: number } } | undefined)
      ?.leftover?.portions;
  const eat = (persons: number, portions: number) => {
    store.write({ command: 'test', by: 'crew', at: ctx.now }, [
      {
        type: 'put',
        kind: 'pantry-item',
        id: leftoverId,
        expectedVersion: null,
        data: leftover(portions),
      },
    ]);
    const restId = created(
      createPlanEntry(store, ctx, {
        date: '2026-11-24',
        mealId: 'abend',
        text: 'Rest von Spaghetti',
        leftoverId,
        persons,
      }),
    );
    return { restId, result: markCooked(store, ctx, restId, { version: 1, takes: [] }) };
  };

  it('takes 2 of 3 portions and leaves the rest of the pantry', () => {
    const { restId, result } = eat(2, 3);
    expect(result.ok).toBe(true);
    expect(portionsOf()).toBe(1);
    expect(amountOf(early)).toBe(250);
    const uncooked = markUncooked(store, ctx, restId, { version: 2 });
    expect(uncooked.ok).toBe(true);
    expect(portionsOf()).toBe(3);
  });

  it('deletes the leftover when nothing is left and brings it back', () => {
    const { restId, result } = eat(2, 2);
    expect(result.ok).toBe(true);
    expect(store.get('pantry-item', leftoverId)).toBeUndefined();
    if (!result.ok) return;
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(portionsOf()).toBe(2);
    expect(planEntrySchema.parse(store.get('plan-entry', restId)?.data).cooked).toBe(false);
  });
});

describe('cooking over the measures of a food (K6)', () => {
  it('books a take back in the unit the item has now: 160 g of onions into 3 pieces', () => {
    const onion: Food = { ...spaghetti, id: 'zwiebel', name: 'Zwiebel', aisle: 'gemuese' };
    store.write({ command: 'food.seed', by: 'system', at: ctx.now }, [
      { type: 'put', kind: 'food', id: onion.id, expectedVersion: null, data: onion },
    ]);
    const pantryId = created(
      createPantryItem(store, ctx, {
        name: 'Zwiebel',
        foodId: 'zwiebel',
        amount: 500,
        unit: 'g',
        locationId: 'vorratsschrank',
        staple: false,
      }),
    );
    const dish = created(
      createRecipe(store, ctx, {
        ...draft,
        title: 'Zwiebeln',
        ingredients: [{ amount: 2, unit: 'stueck', name: 'Zwiebel', foodId: 'zwiebel' }],
      }),
    );
    const entry = created(
      createPlanEntry(store, ctx, {
        date: '2026-11-24',
        mealId: 'abend',
        recipeId: dish,
        persons: 1,
      }),
    );
    const cooked = markCooked(store, ctx, entry, {
      version: 1,
      takes: [{ pantryItemId: pantryId, take: 160 }],
    });
    if (!cooked.ok) throw new Error(cooked.reason);
    expect(amountOf(pantryId)).toBe(340);
    const doc = store.get('pantry-item', pantryId);
    const data = doc?.data as Record<string, unknown>;
    updatePantryItem(store, ctx, pantryId, doc?.version ?? 0, {
      ...data,
      amount: 3,
      unit: 'stueck',
    });
    const back = markUncooked(store, ctx, entry, { version: cooked.value.version });
    expect(back.ok).toBe(true);
    expect(amountOf(pantryId)).toBe(5);
  });
});

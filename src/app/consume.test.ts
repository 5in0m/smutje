// Tests „Verbraucht“ and „Weggeworfen“ against a real store: shrinking, deleting with the photo, the waste note, conflicts, undo, and the leftover from „Gekocht“ (V9, ADR-011, ADR-038).
import { beforeEach, describe, expect, it } from 'vitest';
import { pantryItemSchema, pantryWasteSchema, planEntrySchema } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { consumePantryItem } from './consume.ts';
import type { CommandContext } from './context.ts';
import { markCooked, markUncooked } from './cooking.ts';
import { createPantryItem, listPantry } from './pantry.ts';
import { createProduct } from './products.ts';
import { createPlanEntry } from './plan.ts';
import { createRecipe } from './recipes.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

let store: DocumentStore;
let ctx: CommandContext;
let flourId: string;
let photoId: string;

const created = (result: { ok: boolean; value?: { id: string } }): string => {
  if (!result.ok || result.value === undefined) throw new Error('not created');
  return result.value.id;
};
const versionOf = (itemId: string): number => store.get('pantry-item', itemId)?.version ?? 0;
const wastes = () => store.list('pantry-waste').map((doc) => pantryWasteSchema.parse(doc.data));

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-24T10:00:00.000Z', newId: () => id((ids += 1) + 100) };
  photoId = id(1);
  store.write({ command: 'photo.seed', by: 'system', at: ctx.now }, [
    { type: 'put', kind: 'photo', id: photoId, expectedVersion: null, data: { id: photoId } },
  ]);
  flourId = created(
    createPantryItem(store, ctx, {
      name: 'Mehl',
      amount: 500,
      unit: 'g',
      locationId: 'vorratsschrank',
      photoId,
    }),
  );
});

describe('consumePantryItem', () => {
  it('keeps the rest of an opened pack and notes the waste in one command', () => {
    const result = consumePantryItem(store, ctx, flourId, {
      version: versionOf(flourId),
      choice: { kind: 'fraction', left: 0.5 },
      waste: true,
    });
    expect(result.ok).toBe(true);
    const item = pantryItemSchema.parse(store.get('pantry-item', flourId)?.data);
    expect(item).toMatchObject({ amount: 250, unit: 'g', photoId });
    expect(store.get('photo', photoId)).toBeDefined();
    expect(wastes()).toEqual([
      { id: id(102), date: '2026-11-24', name: 'Mehl', amount: 250, unit: 'g' },
    ]);
  });

  it('with `waste: false` writes no note', () => {
    consumePantryItem(store, ctx, flourId, {
      version: versionOf(flourId),
      choice: { kind: 'left', amount: 0.1, unit: 'kg' },
      waste: false,
    });
    expect(pantryItemSchema.parse(store.get('pantry-item', flourId)?.data).amount).toBe(100);
    expect(wastes()).toEqual([]);
  });

  it('deletes the item with its photo on `all`, and undo brings back both and drops the note', () => {
    const result = consumePantryItem(store, ctx, flourId, {
      version: versionOf(flourId),
      choice: { kind: 'all' },
      waste: true,
    });
    if (!result.ok) throw new Error('consume failed');
    expect(result.value.deleted).toBe(true);
    expect(store.get('pantry-item', flourId)).toBeUndefined();
    expect(store.get('photo', photoId)).toBeUndefined();
    expect(wastes()).toHaveLength(1);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(store.get('pantry-item', flourId)).toBeDefined();
    expect(store.get('photo', photoId)).toBeDefined();
    expect(wastes()).toEqual([]);
  });

  it('undo of a part brings back the amount and removes the note', () => {
    const result = consumePantryItem(store, ctx, flourId, {
      version: versionOf(flourId),
      choice: { kind: 'fraction', left: 0.25 },
      waste: true,
    });
    if (!result.ok) throw new Error('consume failed');
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(pantryItemSchema.parse(store.get('pantry-item', flourId)?.data).amount).toBe(500);
    expect(wastes()).toEqual([]);
  });

  it('refuses too much and writes nothing', () => {
    const result = consumePantryItem(store, ctx, flourId, {
      version: versionOf(flourId),
      choice: { kind: 'left', amount: 600, unit: 'g' },
      waste: true,
    });
    expect(result).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ code: 'too-much' }],
    });
    expect(listPantry(store).items[0]?.item.amount).toBe(500);
    expect(wastes()).toEqual([]);
  });

  it('answers conflict for an old version and not-found for an unknown item', () => {
    const stale = consumePantryItem(store, ctx, flourId, {
      version: 99,
      choice: { kind: 'all' },
      waste: false,
    });
    expect(stale).toMatchObject({ ok: false, reason: 'conflict' });
    const unknown = consumePantryItem(store, ctx, id(77), {
      version: 1,
      choice: { kind: 'all' },
      waste: false,
    });
    expect(unknown).toMatchObject({ ok: false, reason: 'not-found' });
  });
});

describe('leftover from „Gekocht“', () => {
  let entryId: string;
  const cook = (leftoverPortions?: number) =>
    markCooked(store, ctx, entryId, {
      version: store.get('plan-entry', entryId)?.version ?? 0,
      takes: [],
      leftoverPortions,
    });

  beforeEach(() => {
    const recipeId = created(
      createRecipe(store, ctx, {
        title: 'Linsensuppe',
        basis: { kind: 'person' },
        ingredients: [],
        steps: ['Kochen.'],
        tags: [],
        source: { kind: 'editor' },
        reviewNotes: [],
      }),
    );
    entryId = created(
      createPlanEntry(store, ctx, { date: '2026-11-24', mealId: 'abend', recipeId, persons: 4 }),
    );
  });

  it('creates the leftover in the fridge and notes its id in the cookLog', () => {
    expect(cook(2).ok).toBe(true);
    const entry = planEntrySchema.parse(store.get('plan-entry', entryId)?.data);
    const leftoverId = entry.cookLog?.leftoverItemId ?? '';
    const item = pantryItemSchema.parse(store.get('pantry-item', leftoverId)?.data);
    expect(item).toMatchObject({
      name: 'Rest von Linsensuppe',
      locationId: 'kuehlschrank',
      bestBefore: '2026-11-27',
      leftover: { portions: 2 },
    });
  });

  it('makes no leftover without `leftoverPortions`', () => {
    cook();
    const entry = planEntrySchema.parse(store.get('plan-entry', entryId)?.data);
    expect(entry.cookLog?.leftoverItemId).toBeUndefined();
    expect(listPantry(store).items).toHaveLength(1);
  });

  it('refuses a leftover for an entry without a recipe', () => {
    const textId = created(
      createPlanEntry(store, ctx, {
        date: '2026-11-24',
        mealId: 'mittag',
        text: 'Reste',
        persons: 2,
      }),
    );
    const result = markCooked(store, ctx, textId, {
      version: store.get('plan-entry', textId)?.version ?? 0,
      takes: [],
      leftoverPortions: 1,
    });
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('uncooking removes the leftover again', () => {
    cook(2);
    const result = markUncooked(store, ctx, entryId, {
      version: store.get('plan-entry', entryId)?.version ?? 0,
    });
    expect(result.ok).toBe(true);
    expect(listPantry(store).items.map((entry) => entry.item.name)).toEqual(['Mehl']);
  });

  it('a portion of the leftover can be consumed as a half', () => {
    cook(3);
    const leftover = listPantry(store).items.find((entry) => entry.item.leftover !== undefined);
    if (leftover === undefined) throw new Error('no leftover');
    consumePantryItem(store, ctx, leftover.item.id, {
      version: leftover.version,
      choice: { kind: 'fraction', left: 0.5 },
      waste: true,
    });
    expect(store.list('pantry-waste')).toHaveLength(1);
    expect(wastes()[0]).toMatchObject({ name: 'Rest von Linsensuppe', portions: 2 });
  });
});

describe('consumePantryItem with a product', () => {
  it('takes one bottle and keeps half of the open one', () => {
    const wine = created(
      createProduct(store, ctx, {
        name: 'Testwein',
        eans: [],
        packUnit: 'flasche',
        pack: { amount: 750, unit: 'ml' },
      }),
    );
    const item = created(
      createPantryItem(store, ctx, {
        name: 'Testwein',
        productId: wine,
        amount: 1500,
        unit: 'ml',
        locationId: 'vorratsschrank',
      }),
    );
    const one = consumePantryItem(store, ctx, item, {
      version: versionOf(item),
      choice: { kind: 'packs', n: 1 },
      waste: false,
    });
    expect(one.ok).toBe(true);
    expect(pantryItemSchema.parse(store.get('pantry-item', item)?.data).amount).toBe(750);
    const half = consumePantryItem(store, ctx, item, {
      version: versionOf(item),
      choice: { kind: 'fraction', left: 0.5 },
      waste: false,
    });
    expect(half.ok).toBe(true);
    expect(pantryItemSchema.parse(store.get('pantry-item', item)?.data).amount).toBe(375);
  });
});

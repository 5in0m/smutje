// Tests „Vorgekocht“ against a real store: the whole flow at a plan entry, refusals, and a recipe without a plan entry (ADR-064).
import { beforeEach, describe, expect, it } from 'vitest';
import {
  planEntrySchema,
  type Food,
  type PantryItem,
  type PlanEntry,
  type RecipeDraft,
} from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { markCooked, markUncooked, previewCooking } from './cooking.ts';
import { createPantryItem, listPantry } from './pantry.ts';
import { createPlanEntry } from './plan.ts';
import { markPrepared, markUnprepared, prepareNow } from './prepared.ts';
import { createRecipe } from './recipes.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const linsen: Food = {
  id: 'linsen',
  name: 'Linsen',
  synonyms: [],
  aisle: 'trockenware',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
};
const draft: RecipeDraft = {
  title: 'Linsensuppe',
  basis: { kind: 'person' },
  ingredients: [{ amount: 100, unit: 'g', name: 'Linsen', foodId: 'linsen' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};

let store: DocumentStore;
let ctx: CommandContext;
let entryId: string;
let recipeId: string;
let linsenId: string;

const created = (result: { ok: boolean; value?: { id: string } }): string => {
  if (!result.ok || result.value === undefined) throw new Error('not created');
  return result.value.id;
};
const entryOf = (entry: string): { entry: PlanEntry; version: number } => {
  const doc = store.get('plan-entry', entry);
  return { entry: planEntrySchema.parse(doc?.data), version: doc?.version ?? 0 };
};
const itemOf = (itemId: string): PantryItem | undefined =>
  store.get('pantry-item', itemId)?.data as PantryItem | undefined;
const dishes = (): PantryItem[] =>
  listPantry(store)
    .items.map((i) => i.item)
    .filter((i) => i.leftover !== undefined);

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-12-03T10:00:00.000Z', newId: () => id((ids += 1)) };
  store.write({ command: 'food.seed', by: 'system', at: ctx.now }, [
    { type: 'put', kind: 'food', id: 'linsen', expectedVersion: null, data: linsen },
  ]);
  recipeId = created(createRecipe(store, ctx, draft));
  entryId = created(
    createPlanEntry(store, ctx, { date: '2026-12-04', mealId: 'abend', recipeId, persons: 2 }),
  );
  linsenId = created(
    createPantryItem(store, ctx, {
      name: 'Linsen',
      foodId: 'linsen',
      amount: 500,
      unit: 'g',
      locationId: 'vorratsschrank',
      staple: false,
    }),
  );
});

describe('markPrepared flow', () => {
  it('prepares, is eaten by portions only, takes back, and unprepares', () => {
    const first = markPrepared(store, ctx, entryId, {
      version: 1,
      takes: [{ pantryItemId: linsenId, take: 200 }],
      portions: 4,
      locationId: 'kuehlschrank',
    });
    expect(first.ok).toBe(true);
    const prepared = entryOf(entryId).entry;
    expect(prepared.cooked).toBe(false);
    expect(prepared.prepared?.leftoverItemId).toBeDefined();
    const dishId = prepared.prepared?.leftoverItemId ?? '';
    expect(itemOf(linsenId)?.amount).toBe(300);
    expect(itemOf(dishId)).toMatchObject({
      name: 'Vorgekocht: Linsensuppe',
      leftover: { portions: 4 },
      bestBefore: '2026-12-06',
    });

    const again = markPrepared(store, ctx, entryId, {
      version: entryOf(entryId).version,
      takes: [],
      portions: 1,
      locationId: 'kuehlschrank',
    });
    expect(again).toMatchObject({ ok: false, reason: 'conflict' });

    expect(previewCooking(store, entryId)).toMatchObject({
      prepared: true,
      lines: [],
      persons: 2,
    });

    const eaten = markCooked(store, ctx, entryId, { version: entryOf(entryId).version, takes: [] });
    expect(eaten.ok).toBe(true);
    expect(entryOf(entryId).entry.cooked).toBe(true);
    expect(itemOf(dishId)?.leftover?.portions).toBe(2);
    expect(itemOf(linsenId)?.amount).toBe(300);

    const back = markUncooked(store, ctx, entryId, { version: entryOf(entryId).version });
    expect(back.ok).toBe(true);
    expect(itemOf(dishId)?.leftover?.portions).toBe(4);
    expect(entryOf(entryId).entry.prepared).toBeDefined();

    const undone = markUnprepared(store, ctx, entryId, { version: entryOf(entryId).version });
    expect(undone.ok).toBe(true);
    expect(itemOf(linsenId)?.amount).toBe(500);
    expect(itemOf(dishId)).toBeUndefined();
    expect(entryOf(entryId).entry.prepared).toBeUndefined();
  });

  it('keeps a frozen dish for frozenDays', () => {
    markPrepared(store, ctx, entryId, {
      version: 1,
      takes: [],
      portions: 2,
      locationId: 'tiefkuehler',
    });
    expect(dishes()[0]?.bestBefore).toBe('2027-04-02');
  });
});

describe('refusals', () => {
  it('refuses to unprepare an eaten entry', () => {
    markPrepared(store, ctx, entryId, {
      version: 1,
      takes: [],
      portions: 2,
      locationId: 'kuehlschrank',
    });
    markCooked(store, ctx, entryId, { version: entryOf(entryId).version, takes: [] });
    const result = markUnprepared(store, ctx, entryId, { version: entryOf(entryId).version });
    expect(result).toMatchObject({ ok: false, reason: 'conflict' });
  });

  it('refuses to unprepare an entry that is not prepared', () => {
    expect(markUnprepared(store, ctx, entryId, { version: 1 })).toMatchObject({
      ok: false,
      reason: 'conflict',
    });
  });

  it('refuses an unknown place', () => {
    const result = markPrepared(store, ctx, entryId, {
      version: 1,
      takes: [],
      portions: 2,
      locationId: 'keller-x',
    });
    expect(result).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ path: 'locationId', code: 'unknown-location' }],
    });
    expect(
      prepareNow(store, ctx, recipeId, { takes: [], portions: 2, locationId: 'keller-x' }),
    ).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('refuses an entry with a leftover', () => {
    const dish = created(
      createPlanEntry(store, ctx, {
        date: '2026-12-04',
        mealId: 'mittag',
        text: 'Rest',
        persons: 1,
        leftoverId: linsenId,
      }),
    );
    expect(
      markPrepared(store, ctx, dish, {
        version: 1,
        takes: [],
        portions: 1,
        locationId: 'kuehlschrank',
      }),
    ).toMatchObject({ ok: false, reason: 'invalid', findings: [{ code: 'no-recipe' }] });
  });
});

describe('prepareNow', () => {
  it('makes only the dish, no plan entry, and undo brings the pantry back', () => {
    const result = prepareNow(store, ctx, recipeId, {
      takes: [{ pantryItemId: linsenId, take: 200 }],
      portions: 3,
      locationId: 'kuehlschrank',
    });
    if (!result.ok) throw new Error('not prepared');
    expect(itemOf(result.value.itemId)?.leftover?.portions).toBe(3);
    expect(itemOf(linsenId)?.amount).toBe(300);
    expect(store.list('plan-entry')).toHaveLength(1);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(itemOf(result.value.itemId)).toBeUndefined();
    expect(itemOf(linsenId)?.amount).toBe(500);
  });
});

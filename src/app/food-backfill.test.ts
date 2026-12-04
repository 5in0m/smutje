// Tests "Zuordnung nachholen" on an in-memory store: preview counts like the run, one transaction, nothing twice, undo (ADR-031, P21).
import { beforeEach, describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { Recipe } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { backfillFoods, previewBackfill } from './food-backfill.ts';
import { seedFoods } from './foods.ts';
import { createPantryItem, listPantry } from './pantry.ts';
import { getRecipe } from './recipes.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const RECIPE = id(500);
const recipe: Recipe = {
  id: RECIPE,
  title: 'Testauflauf',
  basis: { kind: 'person' },
  ingredients: [
    { amount: 200, unit: 'ml', name: 'Vollmilch' },
    { amount: 100, unit: 'g', name: 'Gouda' },
    { amount: 1, unit: 'prise', name: 'Hausgewürz' },
  ],
  steps: ['Backen.'],
  tags: [],
  source: { kind: 'pdf' },
  reviewNotes: [],
  status: 'approved',
};

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: 'system', now: '2026-11-23T10:00:00.000Z', newId: () => id((ids += 1)) };
  seedFoods(store, ctx, foodCatalog);
  // Written directly, as the collection was before E4: without foods.
  store.write({ command: 'import.recipes', by: 'system', at: ctx.now }, [
    { type: 'put', kind: 'recipe', id: RECIPE, expectedVersion: null, data: recipe },
  ]);
  createPantryItem(store, ctx, {
    name: 'Vollmilch',
    amount: 1,
    unit: 'l',
    locationId: 'vorratsschrank',
    staple: false,
  });
});

const counts = { recipes: 1, ingredients: 2, pantryItems: 1, moved: 1 };

describe('backfillFoods', () => {
  it('counts in the preview what the run does, in one transaction', () => {
    const seq = store.lastSeq();
    expect(previewBackfill(store)).toEqual(counts);
    expect(store.lastSeq()).toBe(seq);
    const result = backfillFoods(store, ctx);
    if (!result.ok || result.value.tx === null) throw new Error('backfill failed');
    expect(result.value).toEqual({ ...counts, tx: result.value.tx });
    const changes = store.changesOfTx(result.value.tx);
    expect(new Set(changes.map((change) => change.command))).toEqual(new Set(['foods.backfill']));
    expect(changes).toHaveLength(2);
    expect(getRecipe(store, RECIPE)?.recipe.ingredients.map((i) => i.foodId)).toEqual([
      'milch',
      'gouda',
      undefined,
    ]);
    expect(listPantry(store).items[0]?.item).toMatchObject({
      foodId: 'milch',
      locationId: 'kuehlschrank',
    });
  });

  it('writes nothing the second time', () => {
    backfillFoods(store, ctx);
    const seq = store.lastSeq();
    expect(backfillFoods(store, ctx)).toEqual({
      ok: true,
      value: { recipes: 0, ingredients: 0, pantryItems: 0, moved: 0, tx: null },
    });
    expect(store.lastSeq()).toBe(seq);
  });

  it('is undone as a whole', () => {
    const result = backfillFoods(store, ctx);
    if (!result.ok || result.value.tx === null) throw new Error('backfill failed');
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(getRecipe(store, RECIPE)?.recipe).toEqual(recipe);
    expect(listPantry(store).items[0]?.item).toMatchObject({ locationId: 'vorratsschrank' });
    expect(listPantry(store).items[0]?.item.foodId).toBeUndefined();
  });
});

describe('backfillFoods, all', () => {
  const RECIPE_ALL = id(501);
  const reassignCounts = { recipes: 1, ingredients: 1, pantryItems: 1, moved: 1 };
  const recipeAll: Recipe = {
    ...recipe,
    id: RECIPE_ALL,
    title: 'Testcurry',
    ingredients: [{ amount: 200, unit: 'ml', name: 'Kokosmilch', foodId: 'milch' }],
  };

  beforeEach(() => {
    backfillFoods(store, ctx); // the first collection gets its foods as before
    store.write({ command: 'import.recipes', by: 'system', at: ctx.now }, [
      { type: 'put', kind: 'recipe', id: RECIPE_ALL, expectedVersion: null, data: recipeAll },
    ]);
    createPantryItem(store, ctx, {
      name: 'Kokosmilch',
      amount: 1,
      unit: 'l',
      locationId: 'kuehlschrank',
      staple: false,
      foodId: 'milch',
    });
  });

  it('counts in the preview what the run does, in one transaction', () => {
    const seq = store.lastSeq();
    expect(previewBackfill(store, 'all')).toEqual(reassignCounts);
    expect(store.lastSeq()).toBe(seq);
    const result = backfillFoods(store, ctx, 'all');
    if (!result.ok || result.value.tx === null) throw new Error('reassign failed');
    expect(result.value).toEqual({ ...reassignCounts, tx: result.value.tx });
    const changes = store.changesOfTx(result.value.tx);
    expect(new Set(changes.map((change) => change.command))).toEqual(new Set(['foods.reassign']));
    expect(changes).toHaveLength(2);
    expect(getRecipe(store, RECIPE_ALL)?.recipe.ingredients[0]?.foodId).toBe('kokosmilch');
  });

  it('has nothing to do the second time', () => {
    backfillFoods(store, ctx, 'all');
    expect(backfillFoods(store, ctx, 'all')).toEqual({
      ok: true,
      value: { recipes: 0, ingredients: 0, pantryItems: 0, moved: 0, tx: null },
    });
  });

  it('is undone as a whole', () => {
    const result = backfillFoods(store, ctx, 'all');
    if (!result.ok || result.value.tx === null) throw new Error('reassign failed');
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(getRecipe(store, RECIPE_ALL)?.recipe).toEqual(recipeAll);
    expect(listPantry(store).items.map((entry) => entry.item.foodId)).toContain('milch');
  });
});

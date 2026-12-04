// Tests the recipe use cases on an in-memory database: versions, conflicts, review status, list, settings (ADR-003, ADR-010).
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecipeDraft } from '../domain/model/schema.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import {
  approveAllWithoutNotes,
  approveRecipe,
  createRecipe,
  deleteRecipe,
  getRecipe,
  listRecipes,
  setRecipeNotes,
  updateRecipe,
} from './recipes.ts';
import { getSettings, setIgnoredTerms } from './settings.ts';
import { getFood, seedFoods } from './foods.ts';
import { undoTx } from './undo.ts';
import { foodCatalog } from '../domain/foods/catalog.de.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const draft = (title: string, extra: Partial<RecipeDraft> = {}): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 100, unit: 'g', name: 'Mehl' }],
  steps: ['Alles verrühren.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  ...extra,
});

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-19T10:00:00.000Z', newId: () => id((ids += 1)) };
});

function create(input: unknown, status?: 'review' | 'approved'): string {
  const result = createRecipe(store, ctx, input, status);
  if (!result.ok) throw new Error(result.reason);
  return result.value.id;
}

describe('create, update, delete', () => {
  it('creates with version 1 and status approved', () => {
    const result = createRecipe(store, ctx, draft('Linsensuppe'));
    expect(result).toEqual({ ok: true, value: { id: id(1), version: 1, tx: 1 } });
    expect(getRecipe(store, id(1))).toMatchObject({
      version: 1,
      recipe: { id: id(1), title: 'Linsensuppe', status: 'approved' },
    });
    expect(store.changesOfTx(1)[0]).toMatchObject({ command: 'recipe.create', by: 'crew' });
  });

  it('refuses an empty title with the path title', () => {
    const result = createRecipe(store, ctx, draft('  '));
    expect(result).toMatchObject({ ok: false, reason: 'invalid', findings: [{ path: 'title' }] });
    expect(store.lastSeq()).toBe(0);
  });

  it('refuses an id or status inside the recipe', () => {
    const result = createRecipe(store, ctx, { ...draft('Suppe'), id: id(9) });
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('updates version 1 to 2 and reports a conflict with 2 for the old version', () => {
    const recipeId = create(draft('Suppe'), 'review');
    expect(updateRecipe(store, ctx, recipeId, 1, draft('Suppe neu'))).toEqual({
      ok: true,
      value: { version: 2, tx: 2 },
    });
    expect(getRecipe(store, recipeId)?.recipe).toMatchObject({
      title: 'Suppe neu',
      status: 'review',
    });
    expect(updateRecipe(store, ctx, recipeId, 1, draft('Suppe alt'))).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 2,
    });
  });

  it('answers not-found for unknown ids', () => {
    expect(updateRecipe(store, ctx, id(99), 1, draft('X'))).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(deleteRecipe(store, ctx, id(99), 1)).toEqual({ ok: false, reason: 'not-found' });
    expect(approveRecipe(store, ctx, id(99), 1)).toEqual({ ok: false, reason: 'not-found' });
    expect(getRecipe(store, id(99))).toBeUndefined();
  });

  it('deletes with the right version only', () => {
    const recipeId = create(draft('Suppe'));
    expect(deleteRecipe(store, ctx, recipeId, 2)).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 1,
    });
    expect(deleteRecipe(store, ctx, recipeId, 1)).toEqual({ ok: true, value: { tx: 2 } });
    expect(getRecipe(store, recipeId)).toBeUndefined();
  });
});

describe('cooking notes (N1)', () => {
  const steps = ['Rühren.', 'Backen.', 'Kühlen.'];
  const stepNotes = [{ step: 1, text: 'Bei uns 10 Minuten länger' }];

  it('sets, changes and clears the notes without touching the rest or the status', () => {
    const recipeId = create(draft('Kuchen', { steps }), 'review');
    const set = setRecipeNotes(store, ctx, recipeId, {
      version: 1,
      stepNotes,
      kitchenNotes: 'Mehr Zimt.',
    });
    expect(set).toMatchObject({ ok: true, value: { version: 2 } });
    expect(getRecipe(store, recipeId)?.recipe).toMatchObject({
      status: 'review',
      title: 'Kuchen',
      stepNotes,
      kitchenNotes: 'Mehr Zimt.',
    });
    expect(
      setRecipeNotes(store, ctx, recipeId, { version: 2, stepNotes: [], kitchenNotes: null }),
    ).toMatchObject({ ok: true });
    const cleared = getRecipe(store, recipeId)?.recipe;
    expect(cleared).toBeDefined();
    expect(cleared).not.toHaveProperty('stepNotes');
    expect(cleared).not.toHaveProperty('kitchenNotes');
  });

  it('refuses a note beyond the last step, a stale version and an unknown recipe', () => {
    const recipeId = create(draft('Kuchen', { steps }));
    expect(
      setRecipeNotes(store, ctx, recipeId, {
        version: 1,
        stepNotes: [{ step: 3, text: 'x' }],
        kitchenNotes: null,
      }),
    ).toMatchObject({ ok: false, reason: 'invalid' });
    expect(
      setRecipeNotes(store, ctx, recipeId, { version: 5, stepNotes, kitchenNotes: null }),
    ).toMatchObject({ ok: false, reason: 'conflict', actualVersion: 1 });
    expect(
      setRecipeNotes(store, ctx, id(99), { version: 1, stepNotes, kitchenNotes: null }),
    ).toEqual({ ok: false, reason: 'not-found' });
  });

  it('can be undone', () => {
    const recipeId = create(draft('Kuchen', { steps }));
    const set = setRecipeNotes(store, ctx, recipeId, {
      version: 1,
      stepNotes,
      kitchenNotes: 'Mehr Zimt.',
    });
    if (!set.ok) throw new Error('set failed');
    expect(undoTx(store, ctx, set.value.tx).ok).toBe(true);
    expect(getRecipe(store, recipeId)?.recipe).not.toHaveProperty('kitchenNotes');
  });

  it('refuses a draft with a note beyond its steps on create and update', () => {
    const bad = draft('Kuchen', { steps, stepNotes: [{ step: 7, text: 'x' }] });
    expect(createRecipe(store, ctx, bad)).toMatchObject({ ok: false, reason: 'invalid' });
    const recipeId = create(draft('Kuchen', { steps }));
    expect(updateRecipe(store, ctx, recipeId, 1, bad)).toMatchObject({ ok: false });
  });
});

describe('list', () => {
  it('sorts by title in German order and sums the minutes', () => {
    create(draft('Linsensuppe mit Möhren', { prepMinutes: 15, cookMinutes: 25 }));
    create(draft('Kürbisrisotto', { totalMinutes: 50, prepMinutes: 10 }));
    create(draft('Apfelpfannkuchen', { tags: ['Süß'] }));
    const { recipes, invalid } = listRecipes(store);
    expect(invalid).toBe(0);
    expect(recipes.map((r) => r.title)).toEqual([
      'Apfelpfannkuchen',
      'Kürbisrisotto',
      'Linsensuppe mit Möhren',
    ]);
    expect(recipes.map((r) => r.totalMinutes)).toEqual([undefined, 50, 40]);
    expect(recipes[0]).toEqual({
      id: id(3),
      title: 'Apfelpfannkuchen',
      basis: { kind: 'person' },
      tags: ['Süß'],
      status: 'approved',
      reviewNoteCount: 0,
      version: 1,
    });
  });

  it('sorts equal titles by id', () => {
    create(draft('Suppe'));
    create(draft('Suppe'));
    expect(listRecipes(store).recipes.map((r) => r.id)).toEqual([id(1), id(2)]);
  });

  it('counts a stored document that fails the schema under invalid', () => {
    create(draft('Suppe'));
    store.write({ command: 'test', by: 'test', at: ctx.now }, [
      { type: 'put', kind: 'recipe', id: id(50), expectedVersion: null, data: { title: '' } },
    ]);
    expect(listRecipes(store)).toMatchObject({ invalid: 1, recipes: [{ title: 'Suppe' }] });
    expect(getRecipe(store, id(50))).toBeUndefined();
  });
});

describe('review', () => {
  const notes = [
    { path: 'title', code: 'uncertain' as const },
    { path: '', code: 'basis' as const, text: 'Personenzahl fehlt' },
  ];

  it('counts the review notes and approves with an empty list and version + 1', () => {
    const recipeId = create(draft('Suppe', { reviewNotes: notes }), 'review');
    expect(listRecipes(store).recipes[0]).toMatchObject({ status: 'review', reviewNoteCount: 2 });
    expect(approveRecipe(store, ctx, recipeId, 1)).toEqual({
      ok: true,
      value: { version: 2, tx: 2 },
    });
    expect(getRecipe(store, recipeId)?.recipe).toMatchObject({
      status: 'approved',
      reviewNotes: [],
    });
    expect(approveRecipe(store, ctx, recipeId, 1)).toMatchObject({
      reason: 'conflict',
      actualVersion: 2,
    });
  });

  it('approves all recipes in review without notes in one command', () => {
    const a = create(draft('A'), 'review');
    const b = create(draft('B', { reviewNotes: notes.slice(0, 1) }), 'review');
    const c = create(draft('C'), 'review');
    create(draft('D'));
    const result = approveAllWithoutNotes(store, ctx);
    expect(result).toEqual({ ok: true, value: { count: 2, tx: 5 } });
    expect(store.changesOfTx(5).map((change) => change.id)).toEqual([a, c]);
    expect(store.changesOfTx(5)[0]?.command).toBe('recipe.approve-clean');
    expect(getRecipe(store, b)?.recipe.status).toBe('review');
    expect(getRecipe(store, c)).toMatchObject({ version: 2, recipe: { status: 'approved' } });
  });

  it('writes nothing if no recipe can be approved', () => {
    create(draft('A'));
    const seq = store.lastSeq();
    expect(approveAllWithoutNotes(store, ctx)).toEqual({
      ok: true,
      value: { count: 0, tx: null },
    });
    expect(store.lastSeq()).toBe(seq);
  });
});

describe('settings', () => {
  it('falls back to the defaults without a document or with an invalid one', () => {
    expect(getSettings(store)).toEqual(defaultSettings);
    store.write({ command: 'test', by: 'test', at: ctx.now }, [
      { type: 'put', kind: 'settings', id: 'household', expectedVersion: null, data: { x: 1 } },
    ]);
    expect(getSettings(store)).toEqual(defaultSettings);
  });

  it('reads a stored document', () => {
    const settings = { ...defaultSettings, householdPersons: 4 };
    store.write({ command: 'test', by: 'test', at: ctx.now }, [
      { type: 'put', kind: 'settings', id: 'household', expectedVersion: null, data: settings },
    ]);
    expect(getSettings(store).householdPersons).toBe(4);
  });
});

describe('food matching on save (F4)', () => {
  beforeEach(() => {
    seedFoods(store, ctx, foodCatalog);
    setIgnoredTerms(store, ctx, { terms: ['wasser'], version: null });
  });

  const withIngredients = (ingredients: RecipeDraft['ingredients']): RecipeDraft =>
    draft('Spargel mit Möhren', { ingredients });

  it('keeps a stored food when the editor sends the ingredients without one', () => {
    const recipeId = create(
      withIngredients([{ amount: 500, unit: 'g', name: 'Spargel', foodId: 'spargel' }]),
    );
    const result = updateRecipe(
      store,
      ctx,
      recipeId,
      1,
      withIngredients([
        { amount: 500, unit: 'g', name: 'Spargel' },
        { amount: 2, name: 'Möhren' },
        { amount: 500, unit: 'ml', name: 'Wasser' },
      ]),
    );
    expect(result.ok).toBe(true);
    expect(getRecipe(store, recipeId)?.recipe.ingredients).toEqual([
      { amount: 500, unit: 'g', name: 'Spargel', foodId: 'spargel' },
      { amount: 2, name: 'Möhren', foodId: 'moehre' },
      { amount: 500, unit: 'ml', name: 'Wasser' },
    ]);
  });

  it('remembers corrections in the same command; undo takes both back', () => {
    const recipeId = create(withIngredients([{ name: 'Nussöl' }]));
    const result = updateRecipe(
      store,
      ctx,
      recipeId,
      1,
      withIngredients([{ name: 'Nussöl', foodId: 'walnuss' }]),
      [{ text: 'Nussöl', foodId: 'walnuss' }],
    );
    if (!result.ok) throw new Error(result.reason);
    expect(getFood(store, 'walnuss')?.food.learned).toEqual(['nussöl']);
    expect(store.changesOfTx(result.value.tx).map((c) => c.kind)).toEqual(['recipe', 'food']);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(getFood(store, 'walnuss')?.food.learned).toBeUndefined();
    expect(getRecipe(store, recipeId)?.recipe.ingredients[0]?.foodId).toBeUndefined();
  });

  it('matches new recipes from the editor by the rules', () => {
    const recipeId = create(withIngredients([{ amount: 2, name: 'Möhren' }]));
    expect(getRecipe(store, recipeId)?.recipe.ingredients[0]?.foodId).toBe('moehre');
  });

  it('gives no household article to an ingredient, also when sent (P29)', () => {
    const recipeId = create(
      withIngredients([
        { name: 'Backpapier' },
        { name: 'Alufolie', foodId: 'alufolie' },
        { name: 'Vollmilch' },
      ]),
    );
    expect(getRecipe(store, recipeId)?.recipe.ingredients.map((i) => i.foodId)).toEqual([
      undefined,
      undefined,
      'milch',
    ]);
  });
});

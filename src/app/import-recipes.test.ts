// Tests the import of a recipe exchange: skipping by source key, status, undo, the size limit, matched foods (ADR-010, ADR-031).
import { beforeEach, describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import { generateRecipes } from '../domain/model/demo.ts';
import type { RecipeDraft, RecipeExchange } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { seedFoods } from './foods.ts';
import { importRecipes } from './import-recipes.ts';
import { getRecipe, listRecipes } from './recipes.ts';
import { setIgnoredTerms } from './settings.ts';
import { undoTx } from './undo.ts';

const draft = (title: string, key?: string): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 100, unit: 'g', name: 'Mehl' }],
  steps: ['Alles verrühren.'],
  tags: [],
  source: key === undefined ? { kind: 'pdf' } : { kind: 'pdf', key },
  reviewNotes: [],
});

const exchange = (recipes: RecipeExchange['recipes']): RecipeExchange => ({
  format: 'smutje.recipes',
  version: 1,
  recipes,
});

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db);
  let ids = 0;
  ctx = {
    by: 'system',
    now: '2026-11-20T10:00:00.000Z',
    newId: () => `00000000-0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`,
  };
});

const three = exchange([draft('A', 'a#1'), draft('B', 'b#1'), draft('C')]);

describe('importRecipes', () => {
  it('creates all, and a second import adds only the one without a key', () => {
    expect(importRecipes(store, ctx, three)).toEqual({
      ok: true,
      value: { created: 3, skipped: 0, tx: 1 },
    });
    expect(importRecipes(store, ctx, three)).toEqual({
      ok: true,
      value: { created: 1, skipped: 2, tx: expect.any(Number) as number },
    });
    expect(listRecipes(store).recipes).toHaveLength(4);
  });

  it('writes nothing when nothing is new', () => {
    importRecipes(store, ctx, exchange([draft('A', 'a#1')]));
    const lastSeq = store.lastSeq();
    expect(importRecipes(store, ctx, exchange([draft('A', 'a#1')]))).toEqual({
      ok: true,
      value: { created: 0, skipped: 1, tx: null },
    });
    expect(store.lastSeq()).toBe(lastSeq);
  });

  it('skips a repeated key inside one file', () => {
    const result = importRecipes(store, ctx, exchange([draft('A', 'k'), draft('A2', 'k')]));
    expect(result).toEqual({ ok: true, value: { created: 1, skipped: 1, tx: 1 } });
  });

  it('sets review when the status is missing and keeps approved', () => {
    importRecipes(store, ctx, exchange([draft('A'), { ...draft('B'), status: 'approved' }]));
    const status = Object.fromEntries(listRecipes(store).recipes.map((r) => [r.title, r.status]));
    expect(status).toEqual({ A: 'review', B: 'approved' });
  });

  it('ignores the id of the file', () => {
    const fileId = '11111111-1111-4111-8111-111111111111';
    importRecipes(store, ctx, exchange([{ ...draft('A'), id: fileId }]));
    expect(store.get('recipe', fileId)).toBeUndefined();
  });

  it('is undone as a whole', () => {
    const result = importRecipes(store, ctx, three);
    if (!result.ok || result.value.tx === null) throw new Error('import failed');
    expect(store.changesOfTx(result.value.tx)[0]?.command).toBe('import.recipes');
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(listRecipes(store).recipes).toHaveLength(0);
  });

  it('takes 5000 recipes in one transaction', () => {
    const recipes = generateRecipes(5000, 3).map((recipe, n) => ({
      ...recipe,
      source: { kind: 'pdf' as const, key: `gen#${String(n)}` },
    }));
    const result = importRecipes(store, ctx, exchange(recipes));
    expect(result).toEqual({ ok: true, value: { created: 5000, skipped: 0, tx: 1 } });
  });

  it('refuses more than 5000 recipes', () => {
    const result = importRecipes(
      store,
      ctx,
      exchange(Array.from({ length: 5001 }, (_, n) => draft(`R${String(n)}`))),
    );
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
    expect(store.lastSeq()).toBe(0);
  });

  it('matches foods like a saved recipe, honours ignored texts and drops unknown foods', () => {
    seedFoods(store, ctx, foodCatalog);
    setIgnoredTerms(store, ctx, { terms: ['salz'], version: null });
    const recipe: RecipeDraft = {
      ...draft('Testauflauf', 'auflauf#1'),
      ingredients: [
        { amount: 200, unit: 'ml', name: 'Vollmilch' },
        { amount: 100, unit: 'g', name: 'Gouda' },
        { amount: 1, unit: 'prise', name: 'Salz' },
        { amount: 50, unit: 'g', name: 'Butter', foodId: 'gibt-es-nicht' },
      ],
    };
    const result = importRecipes(store, ctx, exchange([recipe]));
    if (!result.ok) throw new Error('import failed');
    const id = listRecipes(store).recipes[0]?.id ?? '';
    expect(getRecipe(store, id)?.recipe.ingredients.map((i) => i.foodId)).toEqual([
      'milch',
      'gouda',
      undefined,
      undefined,
    ]);
  });
});

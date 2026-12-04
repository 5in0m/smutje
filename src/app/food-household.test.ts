// Tests dropping household articles from recipes on an in-memory store: counts, one command, nothing the second time, undo (P29, ADR-049).
import { beforeEach, describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { Ingredient, Recipe } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { dropHouseholdFromRecipes } from './food-household.ts';
import { seedFoods } from './foods.ts';
import { getRecipe } from './recipes.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const recipe = (n: number, ingredients: Ingredient[]): Recipe => ({
  id: id(n),
  title: `Rezept ${String(n)}`,
  basis: { kind: 'person' },
  ingredients,
  steps: ['Backen.'],
  tags: [],
  source: { kind: 'pdf' },
  reviewNotes: [],
  status: 'approved',
});

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db);
  let ids = 0;
  ctx = { by: 'system', now: '2026-11-25T10:00:00.000Z', newId: () => id((ids += 1)) };
  seedFoods(store, ctx, foodCatalog);
  // Written directly, as recipes were before D1: with household articles as foods.
  store.write({ command: 'import.recipes', by: 'system', at: ctx.now }, [
    {
      type: 'put',
      kind: 'recipe',
      id: id(501),
      expectedVersion: null,
      data: recipe(501, [
        { name: 'Backpapier', foodId: 'backpapier' },
        { name: 'Vollmilch', foodId: 'milch' },
        { name: 'Alufolie', foodId: 'alufolie' },
      ]),
    },
    {
      type: 'put',
      kind: 'recipe',
      id: id(502),
      expectedVersion: null,
      data: recipe(502, [{ name: 'Holzspieße', foodId: 'holzspiesse' }]),
    },
    {
      type: 'put',
      kind: 'recipe',
      id: id(503),
      expectedVersion: null,
      data: recipe(503, [{ name: 'Gouda', foodId: 'gouda' }]),
    },
  ]);
});

const foodIds = (n: number): (string | undefined)[] =>
  getRecipe(store, id(n))?.recipe.ingredients.map((i) => i.foodId) ?? [];

describe('dropHouseholdFromRecipes', () => {
  it('drops household articles in one command and does nothing the second time', () => {
    const before = store.list('recipe').length;
    expect(dropHouseholdFromRecipes(store, ctx)).toEqual({ recipes: 2, ingredients: 3 });
    expect(foodIds(501)).toEqual([undefined, 'milch', undefined]);
    expect(foodIds(502)).toEqual([undefined]);
    expect(foodIds(503)).toEqual(['gouda']);
    expect(getRecipe(store, id(503))?.version).toBe(1);
    expect(store.list('recipe')).toHaveLength(before);
    expect(getRecipe(store, id(501))?.version).toBe(2);
    expect(getRecipe(store, id(502))?.version).toBe(2);

    expect(dropHouseholdFromRecipes(store, ctx)).toEqual({ recipes: 0, ingredients: 0 });
    expect(getRecipe(store, id(501))?.version).toBe(2);
  });

  it('writes one undoable command', () => {
    const seq = store.lastSeq();
    dropHouseholdFromRecipes(store, ctx);
    const changes = store.changesSince(seq, 100);
    expect(changes.map((c) => c.command)).toEqual(['foods.drop-household', 'foods.drop-household']);
    expect(new Set(changes.map((c) => c.tx)).size).toBe(1);
    expect(changes).toHaveLength(2);
    expect(undoTx(store, ctx, changes[0]?.tx ?? 0).ok).toBe(true);
    expect(foodIds(501)).toEqual(['backpapier', 'milch', 'alufolie']);
  });
});

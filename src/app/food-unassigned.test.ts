// Tests "Noch zuordnen": grouping of ingredients without food, assigning in one command, undo, stale versions (ADR-031).
import { beforeEach, describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { RecipeDraft } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { assignUnassigned, listUnassigned } from './food-unassigned.ts';
import { createFood, getFood, seedFoods } from './foods.ts';
import { createRecipe, getRecipe, updateRecipe } from './recipes.ts';
import { setIgnoredTerms } from './settings.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const draft = (title: string, names: string[]): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: names.map((name) => ({ name })),
  steps: ['Alles verrühren.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

let store: DocumentStore;
let ctx: CommandContext;

function create(title: string, names: string[]): string {
  const result = createRecipe(store, ctx, draft(title, names));
  if (!result.ok) throw new Error(result.reason);
  return result.value.id;
}

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db);
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-19T10:00:00.000Z', newId: () => id((ids += 1)) };
  seedFoods(store, ctx, foodCatalog);
  setIgnoredTerms(store, ctx, { terms: ['wasser'], version: null });
});

describe('listUnassigned', () => {
  it('groups by normalized name, counts recipes, takes the most frequent spelling', () => {
    const a = create('Salat A', ['Kürbiskernöl', 'Wasser', 'Möhren']);
    const b = create('Salat B', ['Kürbiskernöl', 'Kürbiskernöl']);
    const c = create('Salat C', ['kürbiskernöl', 'Zuckerhut-Xyl']);
    expect(listUnassigned(store)).toEqual([
      {
        text: 'Kürbiskernöl',
        recipes: 3,
        ids: [a, b, c].map((recipeId) => ({ id: recipeId, version: 1 })),
      },
      { text: 'Zuckerhut-Xyl', recipes: 1, ids: [{ id: c, version: 1 }] },
    ]);
  });

  it('takes the alphabetically first spelling on a tie', () => {
    create('A', ['kürbiskernöl']);
    create('B', ['Kürbiskernöl']);
    expect(listUnassigned(store)[0]?.text).toBe('kürbiskernöl');
  });

  it('leaves out household articles but keeps unknown texts (P29)', () => {
    const recipeId = create('Kekse', ['Backpapier', 'Quinoa-Pops']);
    expect(getRecipe(store, recipeId)?.recipe.ingredients.map((i) => i.foodId)).toEqual([
      undefined,
      undefined,
    ]);
    expect(listUnassigned(store).map((entry) => entry.text)).toEqual(['Quinoa-Pops']);
  });
});

describe('assignUnassigned', () => {
  function ownFood(): string {
    const made = createFood(store, ctx, {
      food: {
        name: 'Kürbiskernöl',
        synonyms: [],
        aisle: 'trockenware',
        season: [],
        available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        diet: 'vegan',
      },
    });
    if (!made.ok) throw new Error(made.reason);
    return made.value.id;
  }

  it('assigns all recipes in one command, remembers the spelling, undo takes all back', () => {
    create('A', ['Kernöl']);
    create('B', ['kernöl', 'Möhren']);
    const foodId = ownFood();
    const [entry] = listUnassigned(store);
    if (entry === undefined) throw new Error('no entry');
    const result = assignUnassigned(store, ctx, { text: entry.text, foodId, recipes: entry.ids });
    if (!result.ok) throw new Error(result.reason);
    expect(listUnassigned(store)).toEqual([]);
    for (const ref of entry.ids) {
      expect(getRecipe(store, ref.id)?.recipe.ingredients[0]?.foodId).toBe(foodId);
    }
    expect(getFood(store, foodId)?.food.learned).toEqual(['kernöl']);
    expect(store.changesOfTx(result.value.tx)).toHaveLength(3);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(listUnassigned(store)).toHaveLength(1);
    expect(getFood(store, foodId)?.food.learned).toBeUndefined();
  });

  it('writes nothing for a stale version', () => {
    const a = create('A', ['Kernöl']);
    create('B', ['Kernöl']);
    const foodId = ownFood();
    const [entry] = listUnassigned(store);
    if (entry === undefined) throw new Error('no entry');
    updateRecipe(store, ctx, a, 1, draft('A neu', ['Kernöl']));
    const seq = store.lastSeq();
    expect(
      assignUnassigned(store, ctx, { text: entry.text, foodId, recipes: entry.ids }),
    ).toMatchObject({ ok: false, reason: 'conflict', actualVersion: 2 });
    expect(store.lastSeq()).toBe(seq);
  });

  it('answers not-found for an unknown food', () => {
    const a = create('A', ['Kernöl']);
    expect(
      assignUnassigned(store, ctx, {
        text: 'Kernöl',
        foodId: 'mondstein',
        recipes: [{ id: a, version: 1 }],
      }),
    ).toEqual({ ok: false, reason: 'not-found' });
  });
});

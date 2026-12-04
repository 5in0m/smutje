// Tests the snapshot on an in-memory database: order, sequence number, invalid documents (ADR-017).
import { beforeEach, describe, expect, it } from 'vitest';
import { pantrySnapshotResponse } from '../domain/contract/pantry.ts';
import { recipeSnapshotResponse } from '../domain/contract/sync.ts';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { RecipeDraft } from '../domain/model/schema.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { seedFoods, updateFood } from './foods.ts';
import { createRecipe } from './recipes.ts';
import { createPantryItem } from './pantry.ts';
import { pantrySnapshot, recipeSnapshot } from './snapshot.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const draft = (title: string): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 100, unit: 'g', name: 'Mehl' }],
  steps: ['Verrühren.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-19T10:00:00.000Z', newId: () => id((ids += 1)) };
});

describe('recipeSnapshot', () => {
  it('describes an empty database', () => {
    const snapshot = recipeSnapshot(store);
    expect(snapshot).toMatchObject({ format: 1, seq: 0, recipes: [], invalid: 0 });
    expect(snapshot.settings).toEqual(defaultSettings);
    expect(snapshot.foods).toHaveLength(0);
  });

  it('takes the foods from the database: seeded, then changed', () => {
    seedFoods(store, ctx);
    expect(recipeSnapshot(store).foods).toHaveLength(foodCatalog.length);
    const spargel = foodCatalog.find((food) => food.id === 'spargel');
    if (spargel === undefined) throw new Error('catalog has no spargel');
    const changed = { ...spargel, season: [5], available: [5, 6] };
    expect(updateFood(store, ctx, 'spargel', 1, changed).ok).toBe(true);
    expect(recipeSnapshot(store).foods.find((food) => food.id === 'spargel')).toEqual(changed);
  });

  it('lists recipes sorted by title with their versions and the current seq', () => {
    for (const title of ['Zwiebelkuchen', 'Apfelmus', 'Möhrensuppe'])
      createRecipe(store, ctx, draft(title));
    const snapshot = recipeSnapshot(store);
    expect(snapshot.recipes.map((r) => r.recipe.title)).toEqual([
      'Apfelmus',
      'Möhrensuppe',
      'Zwiebelkuchen',
    ]);
    expect(snapshot.recipes.every((r) => r.version === 1)).toBe(true);
    expect(snapshot.seq).toBe(store.lastSeq());
    expect(snapshot.seq).toBeGreaterThan(0);
    expect(recipeSnapshotResponse.safeParse(snapshot).success).toBe(true);
  });

  it('counts a document that fails the schema as invalid', () => {
    createRecipe(store, ctx, draft('Apfelmus'));
    store.write({ command: 'test.break', by: 'crew', at: ctx.now }, [
      { type: 'put', kind: 'recipe', id: id(99), expectedVersion: null, data: { kaputt: true } },
    ]);
    const snapshot = recipeSnapshot(store);
    expect(snapshot.recipes).toHaveLength(1);
    expect(snapshot.invalid).toBe(1);
  });
});

describe('pantrySnapshot', () => {
  it('has the sequence number of the data, items by name, and fits its contract', () => {
    for (const name of ['Zucker', 'Äpfel']) {
      createPantryItem(store, ctx, { name, locationId: 'vorratsschrank', staple: false });
    }
    const snapshot = pantrySnapshot(store, '2026-11-21');
    expect(snapshot.seq).toBe(store.lastSeq());
    expect(snapshot.items.map((entry) => entry.item.name)).toEqual(['Äpfel', 'Zucker']);
    expect(snapshot.settings).toEqual(defaultSettings);
    expect(pantrySnapshotResponse.parse(snapshot)).toEqual(snapshot);
  });
});

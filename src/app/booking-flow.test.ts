// Tests the way from a loaded collection to the pantry: matched foods give the aisle of the line and the location of the bought item (ADR-031, P21).
import { beforeEach, describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { RecipeDraft } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { seedFoods } from './foods.ts';
import { importRecipes } from './import-recipes.ts';
import { listPantry } from './pantry.ts';
import { createPlanEntry } from './plan.ts';
import { listRecipes } from './recipes.ts';
import { sendShoppingEvents } from './shopping-events.ts';
import { createShoppingList, getCurrentList } from './shopping.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const recipe: RecipeDraft = {
  title: 'Testauflauf',
  basis: { kind: 'person' },
  ingredients: [
    { amount: 200, unit: 'ml', name: 'Vollmilch' },
    { amount: 100, unit: 'g', name: 'Gouda' },
  ],
  steps: ['Backen.'],
  tags: [],
  source: { kind: 'pdf', key: 'auflauf#1' },
  reviewNotes: [],
};

let store: DocumentStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: id(999), now: '2026-11-23T10:00:00.000Z', newId: () => id((ids += 1)) };
  seedFoods(store, ctx, foodCatalog);
});

describe('loaded collection to pantry', () => {
  it('puts the bought milk into the fridge', () => {
    importRecipes(store, ctx, { format: 'smutje.recipes', version: 1, recipes: [recipe] });
    const recipeId = listRecipes(store).recipes[0]?.id ?? '';
    createPlanEntry(store, ctx, { date: '2026-11-24', mealId: 'abend', recipeId, persons: 2 });
    const created = createShoppingList(store, ctx, { from: '2026-11-23', to: '2026-11-29' });
    if (!created.ok) throw new Error(created.reason);
    const milk = getCurrentList(store)?.list.lines.find((line) => line.foodId === 'milch');
    expect(milk).toMatchObject({ foodId: 'milch', aisle: 'kuehlregal' });
    const sent = sendShoppingEvents(store, ctx, [
      {
        id: id(500),
        listId: created.value.id,
        key: milk?.key ?? '',
        basedOn: null,
        status: 'bought',
        at: '2026-11-23T11:00:00.000Z',
      },
    ]);
    expect(sent.ok).toBe(true);
    const items = listPantry(store).items.map((entry) => entry.item);
    expect(items).toEqual([
      expect.objectContaining({ foodId: 'milch', locationId: 'kuehlschrank' }),
    ]);
  });
});

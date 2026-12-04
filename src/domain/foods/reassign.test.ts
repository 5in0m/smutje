// Tests planReassign: which assigned ingredients and pantry items change their food, what stays protected, and which items move (ADR-031, ADR-047).
import { describe, expect, it } from 'vitest';
import type { Ingredient, PantryItem, Recipe } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import type { BackfillInput } from './backfill.ts';
import { foodCatalog } from './catalog.de.ts';
import { normalizeName } from './normalize.ts';
import { planReassign } from './reassign.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const recipe = (n: number, ingredients: Ingredient[]): { recipe: Recipe; version: number } => ({
  recipe: {
    id: id(n),
    title: `Rezept ${String(n)}`,
    basis: { kind: 'person' },
    ingredients,
    steps: ['Kochen.'],
    tags: [],
    source: { kind: 'editor' },
    reviewNotes: [],
    status: 'approved',
  },
  version: 3,
});
const item = (
  n: number,
  name: string,
  locationId: string,
  extra: Partial<PantryItem> = {},
): { item: PantryItem; version: number } => ({
  item: { id: id(100 + n), name, locationId, staple: false, ...extra },
  version: 2,
});
const input = (over: Partial<BackfillInput>): BackfillInput => ({
  recipes: [],
  pantry: [],
  foods: foodCatalog,
  ignored: new Set(),
  locations: [...defaultSettings.locations, { id: 'keller' }],
  ...over,
});
const foodsOf = (plan: ReturnType<typeof planReassign>): (string | undefined)[] =>
  (plan.recipes[0]?.recipe.ingredients ?? []).map((i) => i.foodId);

describe('planReassign, recipes', () => {
  it('moves an assigned ingredient to a newer food', () => {
    const plan = planReassign(
      input({ recipes: [recipe(1, [{ name: 'Kokosmilch', foodId: 'milch' }])] }),
    );
    expect(foodsOf(plan)).toEqual(['kokosmilch']);
    expect(plan.recipes[0]?.assigned).toBe(1);
    expect(plan.recipes[0]?.version).toBe(3);
  });

  it('finds the old food again when the catalog has no newer one', () => {
    const plan = planReassign(
      input({
        recipes: [recipe(1, [{ name: 'Kokosmilch', foodId: 'milch' }])],
        foods: foodCatalog.filter((f) => f.id !== 'kokosmilch'),
      }),
    );
    expect(plan.recipes).toEqual([]);
  });

  it('keeps a learned spelling', () => {
    const foods = foodCatalog.map((f) =>
      f.id === 'olivenoel' ? { ...f, learned: [normalizeName('Nussöl')] } : f,
    );
    const plan = planReassign(
      input({ recipes: [recipe(1, [{ name: 'Nussöl', foodId: 'olivenoel' }])], foods }),
    );
    expect(plan.recipes).toEqual([]);
  });

  it('drops the food of an ignored text', () => {
    const plan = planReassign(
      input({
        recipes: [recipe(1, [{ name: 'Wasser', foodId: 'milch' }])],
        ignored: new Set(['wasser']),
      }),
    );
    expect(foodsOf(plan)).toEqual([undefined]);
    expect(plan.recipes[0]?.recipe.ingredients[0]).not.toHaveProperty('foodId');
    expect(plan.recipes[0]?.assigned).toBe(1);
  });

  it('keeps a known own food without a match', () => {
    const gouda = foodCatalog.find((f) => f.id === 'gouda');
    if (gouda === undefined) throw new Error('catalog without gouda');
    const own = { ...gouda, id: 'eigene-mischung', name: 'Eigene Mischung', synonyms: [] };
    const plan = planReassign(
      input({
        recipes: [recipe(1, [{ name: 'Hausgewürz', foodId: 'eigene-mischung' }])],
        foods: [...foodCatalog, own],
      }),
    );
    expect(plan.recipes).toEqual([]);
  });

  it('replaces an unknown food by the match, or drops it without one', () => {
    const plan = planReassign(
      input({
        recipes: [
          recipe(1, [
            { name: 'Gouda', foodId: 'gibt-es-nicht' },
            { name: 'Zauberpulver', foodId: 'gibt-es-nicht' },
            { name: 'Gouda' },
          ]),
        ],
      }),
    );
    expect(foodsOf(plan)).toEqual(['gouda', undefined, 'gouda']);
  });

  it('counts only changed ingredients and keeps the others as the same object', () => {
    const keep: Ingredient = { name: 'Gouda', foodId: 'gouda' };
    const plan = planReassign(
      input({
        recipes: [
          recipe(1, [
            { name: 'Kokosmilch', foodId: 'milch' },
            { name: 'Gouda', foodId: 'gibt-es-nicht' },
            keep,
          ]),
        ],
      }),
    );
    expect(plan.recipes[0]?.assigned).toBe(2);
    expect(plan.recipes[0]?.recipe.ingredients[2]).toBe(keep);
  });
});

describe('planReassign, household articles (P29)', () => {
  it('drops a household article from an ingredient but assigns it to a pantry item', () => {
    const plan = planReassign(
      input({
        recipes: [recipe(1, [{ name: 'Alufolie', foodId: 'alufolie' }])],
        pantry: [item(1, 'Alufolie', 'vorratsschrank')],
      }),
    );
    expect(foodsOf(plan)).toEqual([undefined]);
    expect(plan.pantry.map(({ item: i }) => [i.foodId, i.locationId])).toEqual([
      ['alufolie', 'haushaltsschrank'],
    ]);
  });
});

describe('planReassign, pantry', () => {
  const summary = (plan: ReturnType<typeof planReassign>): unknown[] =>
    plan.pantry.map(({ item, moved }) => [item.foodId, item.locationId, moved]);

  it('moves an item out of the place of its old food', () => {
    const plan = planReassign(
      input({ pantry: [item(1, 'Kokosmilch', 'kuehlschrank', { foodId: 'milch' })] }),
    );
    expect(summary(plan)).toEqual([['kokosmilch', 'vorratsschrank', true]]);
  });

  it('keeps an own location', () => {
    const plan = planReassign(
      input({ pantry: [item(1, 'Kokosmilch', 'keller', { foodId: 'milch' })] }),
    );
    expect(summary(plan)).toEqual([['kokosmilch', 'keller', false]]);
  });

  it('assigns and moves an item without food as the catch-up does', () => {
    const plan = planReassign(input({ pantry: [item(1, 'Vollmilch', 'vorratsschrank')] }));
    expect(summary(plan)).toEqual([['milch', 'kuehlschrank', true]]);
    expect(plan.pantry[0]?.version).toBe(2);
  });

  it('leaves out products, leftovers and unchanged items', () => {
    const plan = planReassign(
      input({
        pantry: [
          item(1, 'Kokosmilch', 'kuehlschrank', { foodId: 'milch', productId: id(9) }),
          item(2, 'Rest von Gouda', 'kuehlschrank', {
            leftover: { recipeId: id(1), portions: 2 },
          }),
          item(3, 'Gouda', 'kuehlschrank', { foodId: 'gouda' }),
        ],
      }),
    );
    expect(plan.pantry).toEqual([]);
  });
});

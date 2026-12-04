// Tests planBackfill: which ingredients and pantry items get a food, which items move, and what stays (ADR-031, P21).
import { describe, expect, it } from 'vitest';
import type { Ingredient, PantryItem, Recipe } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import { planBackfill, type BackfillInput } from './backfill.ts';
import { foodCatalog } from './catalog.de.ts';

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
  foodId?: string,
): { item: PantryItem; version: number } => ({
  item: {
    id: id(100 + n),
    name,
    locationId,
    staple: false,
    ...(foodId === undefined ? {} : { foodId }),
  },
  version: 2,
});
const input = (over: Partial<BackfillInput>): BackfillInput => ({
  recipes: [],
  pantry: [],
  foods: foodCatalog,
  ignored: new Set(),
  locations: defaultSettings.locations,
  ...over,
});

describe('planBackfill, recipes', () => {
  it('assigns open ingredients and keeps a set but unknown food', () => {
    const plan = planBackfill(
      input({
        recipes: [
          recipe(1, [
            { amount: 100, unit: 'g', name: 'Gouda' },
            { amount: 50, unit: 'g', name: 'Butter', foodId: 'eigene-butter' },
          ]),
        ],
      }),
    );
    expect(plan.recipes).toHaveLength(1);
    expect(plan.recipes[0]?.assigned).toBe(1);
    expect(plan.recipes[0]?.version).toBe(3);
    expect(plan.recipes[0]?.recipe.ingredients.map((i) => i.foodId)).toEqual([
      'gouda',
      'eigene-butter',
    ]);
  });

  it('leaves out a recipe with nothing to assign, and ignored texts stay open', () => {
    const plan = planBackfill(
      input({
        recipes: [recipe(1, [{ name: 'Gouda', foodId: 'gouda' }]), recipe(2, [{ name: 'Salz' }])],
        ignored: new Set(['salz']),
      }),
    );
    expect(plan.recipes).toEqual([]);
  });

  it('gives a second spelling the food of an assigned one in the same recipe', () => {
    const plan = planBackfill(
      input({
        recipes: [recipe(1, [{ name: 'Gouda', foodId: 'kaese' }, { name: 'gouda' }])],
      }),
    );
    expect(plan.recipes[0]?.recipe.ingredients.map((i) => i.foodId)).toEqual(['kaese', 'kaese']);
    expect(plan.recipes[0]?.assigned).toBe(1);
  });
});

describe('planBackfill, household articles (P29)', () => {
  it('gives an ingredient no household article, but a pantry item gets it', () => {
    const plan = planBackfill(
      input({
        recipes: [recipe(1, [{ name: 'Backpapier' }, { name: 'Vollmilch' }])],
        pantry: [item(1, 'Backpapier', 'vorratsschrank')],
      }),
    );
    expect(plan.recipes[0]?.recipe.ingredients.map((i) => i.foodId)).toEqual([undefined, 'milch']);
    expect(plan.pantry.map(({ item: i }) => [i.foodId, i.locationId])).toEqual([
      ['backpapier', 'haushaltsschrank'],
    ]);
  });
});

describe('planBackfill, pantry', () => {
  it('assigns and moves only out of the default location', () => {
    const plan = planBackfill(
      input({
        pantry: [
          item(1, 'Vollmilch', 'vorratsschrank'),
          item(2, 'Vollmilch', 'keller'),
          item(3, 'Nudeln', 'vorratsschrank'),
          item(4, 'Gouda', 'vorratsschrank', 'gouda'),
          item(5, 'Unbekanntes Zeug', 'vorratsschrank'),
        ],
        locations: [...defaultSettings.locations, { id: 'keller' }],
      }),
    );
    expect(
      plan.pantry.map(({ item, moved }) => [item.id, item.foodId, item.locationId, moved]),
    ).toEqual([
      [id(101), 'milch', 'kuehlschrank', true],
      [id(102), 'milch', 'keller', false],
      [id(103), 'nudeln', 'vorratsschrank', false],
    ]);
    expect(plan.pantry[0]?.version).toBe(2);
  });

  it('skips an ignored name', () => {
    const plan = planBackfill(
      input({ pantry: [item(1, 'Salz', 'vorratsschrank')], ignored: new Set(['salz']) }),
    );
    expect(plan.pantry).toEqual([]);
  });

  it('leaves a leftover as it is', () => {
    const rest = item(1, 'Rest von Gouda', 'vorratsschrank');
    rest.item.leftover = { recipeId: id(1), portions: 2 };
    const plan = planBackfill(input({ pantry: [rest] }));
    expect(plan.pantry).toEqual([]);
  });
});

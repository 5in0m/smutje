// Tests the pure functions on the recipe snapshot of the device (ADR-017).
import { describe, expect, it } from 'vitest';
import type { RecipeSnapshot } from '../../domain/contract/sync.ts';
import type { Food, Recipe } from '../../domain/model/schema.ts';
import { snapshot } from '../local/store-contract.ts';
import {
  recipeOf,
  summariesOf,
  withFood,
  withNewFood,
  withoutFood,
  withRecipe,
  withoutRecipe,
} from './recipes-area.ts';

const recipe = (n: number, title: string, extra: Partial<Recipe> = {}): Recipe => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Linsen' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  status: 'approved',
  ...extra,
});

const withThree = (): RecipeSnapshot => ({
  ...snapshot(7),
  foods: [],
  recipes: [
    { recipe: recipe(1, 'Bohnensuppe'), version: 1 },
    { recipe: recipe(2, 'Linsensuppe'), version: 3 },
    { recipe: recipe(3, 'Zwiebelkuchen'), version: 2 },
  ],
});

const titles = (s: RecipeSnapshot): string[] => s.recipes.map((entry) => entry.recipe.title);
const sameOutside = (a: RecipeSnapshot, b: RecipeSnapshot): void => {
  expect(b.seq).toBe(a.seq);
  expect(b.foods).toEqual(a.foods);
  expect(b.settings).toEqual(a.settings);
};

describe('summariesOf', () => {
  it('lists every recipe in the order of the snapshot', () => {
    const list = summariesOf(withThree());
    expect(list.map((s) => s.title)).toEqual(['Bohnensuppe', 'Linsensuppe', 'Zwiebelkuchen']);
    expect(list.map((s) => s.version)).toEqual([1, 3, 2]);
  });
});

describe('recipeOf', () => {
  it('finds a recipe with its version', () => {
    const found = recipeOf(withThree(), recipe(2, '').id);
    expect(found?.recipe.title).toBe('Linsensuppe');
    expect(found?.version).toBe(3);
  });

  it('returns nothing for an unknown id', () => {
    expect(recipeOf(withThree(), 'missing')).toBeUndefined();
  });
});

describe('withRecipe', () => {
  it('sorts a new recipe by title', () => {
    const before = withThree();
    const after = withRecipe(before, recipe(4, 'Apfelpfannkuchen'), 1);
    expect(titles(after)).toEqual([
      'Apfelpfannkuchen',
      'Bohnensuppe',
      'Linsensuppe',
      'Zwiebelkuchen',
    ]);
    sameOutside(before, after);
  });

  it('puts a new recipe between two others', () => {
    expect(titles(withRecipe(withThree(), recipe(4, 'Kürbisrisotto'), 1))).toEqual([
      'Bohnensuppe',
      'Kürbisrisotto',
      'Linsensuppe',
      'Zwiebelkuchen',
    ]);
  });

  it('replaces a recipe with the same id and keeps the count', () => {
    const before = withThree();
    const after = withRecipe(before, recipe(2, 'Rote Linsensuppe'), 4);
    expect(after.recipes).toHaveLength(3);
    expect(titles(after)).toEqual(['Bohnensuppe', 'Rote Linsensuppe', 'Zwiebelkuchen']);
    expect(recipeOf(after, recipe(2, '').id)?.version).toBe(4);
    sameOutside(before, after);
  });

  it('orders equal titles by id and leaves the input alone', () => {
    const before = withThree();
    const after = withRecipe(before, recipe(0, 'Bohnensuppe'), 1);
    expect(after.recipes.map((entry) => entry.recipe.id.slice(-1))).toEqual(['0', '1', '2', '3']);
    expect(before.recipes).toHaveLength(3);
  });
});

describe('withoutRecipe', () => {
  it('removes the recipe', () => {
    const before = withThree();
    const after = withoutRecipe(before, recipe(2, '').id);
    expect(titles(after)).toEqual(['Bohnensuppe', 'Zwiebelkuchen']);
    sameOutside(before, after);
  });

  it('ignores an unknown id', () => {
    const before = withThree();
    const after = withoutRecipe(before, 'missing');
    expect(after.recipes).toHaveLength(3);
    sameOutside(before, after);
  });
});

describe('withFood', () => {
  const food = (id: string, name: string): Food => ({
    id,
    name,
    synonyms: [],
    aisle: 'gemuese',
    season: [],
    available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    diet: 'vegan',
  });

  it('replaces the food with the same id and keeps the others and the recipes', () => {
    const before = { ...withThree(), foods: [food('kohl', 'Kohl'), food('lauch', 'Lauch')] };
    const after = withFood(before, { ...food('lauch', 'Porree'), season: [9] });
    expect(after.foods.map((f) => f.name)).toEqual(['Kohl', 'Porree']);
    expect(after.recipes).toBe(before.recipes);
    expect(withFood(before, food('neu', 'Neu')).foods).toEqual(before.foods);
  });
});

describe('withNewFood and withoutFood', () => {
  const own = {
    id: 'pesto',
    name: 'Pesto',
    synonyms: [],
    aisle: 'sonstiges' as const,
    season: [],
    available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    diet: 'vegan' as const,
  };
  it('adds a food once and removes it again', () => {
    const base = { ...withThree(), foods: [] };
    const added = withNewFood(withNewFood(base, own), own);
    expect(added.foods).toEqual([own]);
    expect(withoutFood(added, 'pesto').foods).toEqual([]);
  });
});

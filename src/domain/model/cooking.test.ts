// Tests „Gekocht“ with fixed data: need per persons, earliest best-before first, short amount, a former staple taken like any item (V10), only ticked ingredients, what is missing, bottles in the fill (ADR-011, ADR-045, ADR-048).
import { describe, expect, it } from 'vitest';
import { missingForCooking, planConsumption } from './cooking.ts';
import type { Food, PantryItem, PlanEntry, Product, Recipe } from './schema.ts';
import { defaultSettings } from './settings.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const recipe: Recipe = {
  id: id(1),
  status: 'approved',
  title: 'Spaghetti',
  basis: { kind: 'person' },
  ingredients: [
    { amount: 100, unit: 'g', name: 'Spaghetti', foodId: 'spaghetti' },
    { name: 'Salz', foodId: 'salz' },
    { amount: 1, unit: 'el', name: 'Öl' },
  ],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};
const entry: PlanEntry = {
  id: id(2),
  date: '2026-11-23',
  mealId: 'abend',
  recipeId: id(1),
  persons: 4,
  cooked: false,
};
const item = (n: number, extra: Partial<PantryItem>): PantryItem => ({
  id: id(n),
  name: 'Spaghetti',
  foodId: 'spaghetti',
  locationId: 'vorratsschrank',
  ...extra,
});
const consume = (pantry: PantryItem[], r: Recipe = recipe) =>
  planConsumption({ entry, recipe: r, pantry, foods: [], products: [], settings: defaultSettings })
    .lines;

describe('planConsumption', () => {
  it('takes the earliest best-before first, the one without date last', () => {
    const lines = consume([
      item(11, { amount: 500, unit: 'g' }),
      item(10, { amount: 250, unit: 'g', bestBefore: '2026-11-22' }),
    ]);
    expect(lines).toEqual([
      {
        ingredientName: 'Spaghetti',
        foodId: 'spaghetti',
        amount: 400,
        unit: 'g',
        pantryItemId: id(10),
        take: 250,
      },
      {
        ingredientName: 'Spaghetti',
        foodId: 'spaghetti',
        amount: 400,
        unit: 'g',
        pantryItemId: id(11),
        take: 150,
      },
    ]);
  });

  it('names what is missing', () => {
    expect(consume([item(10, { amount: 100, unit: 'g' })])).toEqual([
      expect.objectContaining({ pantryItemId: id(10), take: 100, shortBy: 300 }),
    ]);
    expect(consume([])).toEqual([
      { ingredientName: 'Spaghetti', foodId: 'spaghetti', amount: 400, unit: 'g', shortBy: 400 },
    ]);
  });

  it('takes in the unit of the pantry item, only within the same family', () => {
    expect(
      consume([item(10, { amount: 1, unit: 'kg' }), item(11, { amount: 2, unit: 'packung' })]),
    ).toEqual([expect.objectContaining({ pantryItemId: id(10), take: 0.4 })]);
  });

  it('takes from a former staple like from any item with an amount (V10, ADR-053)', () => {
    const lines = consume([
      item(10, { amount: 1000, unit: 'g', staple: true }),
      item(11, { amount: 100, unit: 'g' }),
    ]);
    expect(lines.reduce((sum, line) => sum + (line.take ?? 0), 0)).toBe(400);
    expect(lines.every((line) => line.shortBy === undefined)).toBe(true);
  });

  it('shares the stock between ingredients of the same food', () => {
    const twice: Recipe = {
      ...recipe,
      ingredients: [recipe.ingredients[0], recipe.ingredients[0]].filter((i) => i !== undefined),
    };
    const lines = consume([item(10, { amount: 500, unit: 'g' })], twice);
    expect(lines.map((line) => [line.take, line.shortBy])).toEqual([
      [400, undefined],
      [100, 300],
    ]);
  });

  it('uses the multiple for a fixed basis', () => {
    const fixed: Recipe = { ...recipe, basis: { kind: 'fixed', amount: 1, unit: 'stueck' } };
    expect(consume([], fixed)[0]?.shortBy).toBe(100);
  });

  it('names the ingredients without a food, once, without ignored texts', () => {
    const r: Recipe = {
      ...recipe,
      ingredients: [
        { amount: 100, unit: 'g', name: 'Gouda', foodId: 'gouda' },
        { amount: 1, unit: 'tl', name: 'Hausgewürz' },
        { amount: 1, unit: 'prise', name: 'Salz' },
        { name: 'hausgewürz' },
      ],
    };
    const settings = { ...defaultSettings, ignoredTerms: ['salz'] };
    const result = planConsumption({
      entry,
      recipe: r,
      pantry: [],
      foods: [],
      products: [],
      settings,
    });
    expect(result.unmatched).toEqual(['Hausgewürz']);
  });
});

const pan: Recipe = {
  ...recipe,
  title: 'Testpfanne',
  ingredients: [
    { amount: 100, unit: 'g', name: 'Butter', foodId: 'butter' },
    { amount: 200, unit: 'g', name: 'Spaghetti', foodId: 'spaghetti' },
    { amount: 1, unit: 'prise', name: 'Hausgewürz' },
  ],
};
const butter = (amount: number): PantryItem =>
  item(20, { name: 'Butter', foodId: 'butter', locationId: 'kuehlschrank', amount, unit: 'g' });
const cookPan = (pantry: PantryItem[], only?: ReadonlySet<number>) =>
  planConsumption({
    entry: { persons: 1 },
    recipe: pan,
    pantry,
    foods: [],
    products: [],
    settings: defaultSettings,
    ...(only === undefined ? {} : { only }),
  });

describe('planConsumption with ticked ingredients', () => {
  it('takes only the ticked ones', () => {
    expect(cookPan([butter(500)], new Set([0]))).toEqual({
      lines: [
        {
          ingredientName: 'Butter',
          foodId: 'butter',
          amount: 100,
          unit: 'g',
          pantryItemId: id(20),
          take: 100,
        },
      ],
      unmatched: [],
    });
  });

  it('takes all without a selection', () => {
    const result = cookPan([butter(500)]);
    expect(result.lines.map((line) => line.ingredientName)).toEqual(['Butter', 'Spaghetti']);
    expect(result.unmatched).toEqual(['Hausgewürz']);
  });

  it('names a food without any stock as short by the whole need', () => {
    expect(cookPan([butter(500)]).lines[1]).toEqual({
      ingredientName: 'Spaghetti',
      foodId: 'spaghetti',
      amount: 200,
      unit: 'g',
      shortBy: 200,
    });
  });
});

describe('missingForCooking', () => {
  it('names short, missing and unassigned ingredients', () => {
    expect(missingForCooking(cookPan([butter(50)]))).toEqual([
      { name: 'Butter', reason: 'short', short: { amount: 50, unit: 'g' } },
      { name: 'Spaghetti', reason: 'none', short: { amount: 200, unit: 'g' } },
      { name: 'Hausgewürz', reason: 'no-food' },
    ]);
  });

  it('is empty when everything is there', () => {
    const spaghetti = item(21, { amount: 500, unit: 'g' });
    expect(missingForCooking(cookPan([butter(500), spaghetti], new Set([0, 1])))).toEqual([]);
  });
});

const wine: Product = {
  id: id(30),
  name: 'Testwein',
  foodId: 'testwein',
  eans: [],
  packUnit: 'flasche',
  pack: { amount: 750, unit: 'ml' },
  prices: [{ at: '2026-11-12T10:00:00.000Z', by: id(900), cents: 499 }],
};
const chips: Product = {
  id: id(31),
  name: 'Testchips',
  foodId: 'testchips',
  eans: [],
  packUnit: 'tuete',
  prices: [],
};
const wineWithoutFill: Product = {
  id: id(32),
  name: 'Landwein',
  foodId: 'testwein',
  eans: [],
  packUnit: 'flasche',
  prices: [],
};
const one = (ingredient: Recipe['ingredients'][number]): Recipe => ({
  ...recipe,
  basis: { kind: 'fixed', amount: 1, unit: 'stueck' },
  ingredients: [ingredient],
});
const stock = (n: number, extra: Partial<PantryItem>): PantryItem =>
  item(n, { name: 'Testwein', foodId: 'testwein', productId: wine.id, ...extra });
const cookWith = (r: Recipe, pantry: PantryItem[], products: Product[]) =>
  planConsumption({ entry, recipe: r, pantry, foods: [], products, settings: defaultSettings })
    .lines;

describe('planConsumption with the fill of a product', () => {
  const bottles = (amount: number) =>
    one({ amount, unit: 'flasche', name: 'Weißwein', foodId: 'testwein' });

  it('takes one bottle as 750 ml', () => {
    expect(cookWith(bottles(1), [stock(40, { amount: 1500, unit: 'ml' })], [wine])).toEqual([
      {
        ingredientName: 'Weißwein',
        foodId: 'testwein',
        amount: 750,
        unit: 'ml',
        pantryItemId: id(40),
        take: 750,
      },
    ]);
  });

  it('names what is missing in ml', () => {
    expect(cookWith(bottles(2), [stock(40, { amount: 1050, unit: 'ml' })], [wine])).toEqual([
      expect.objectContaining({ unit: 'ml', take: 1050, shortBy: 450 }),
    ]);
  });

  it('gives no line for stock of a product without fill in another unit', () => {
    const r = one({ amount: 200, unit: 'g', name: 'Chips', foodId: 'testchips' });
    const tueten = item(41, {
      name: 'Testchips',
      foodId: 'testchips',
      productId: chips.id,
      amount: 3,
      unit: 'packung',
    });
    expect(cookWith(r, [tueten], [chips])).toEqual([]);
  });

  it('takes bottles from counted bottles as before', () => {
    const counted = stock(42, { productId: wineWithoutFill.id, amount: 3, unit: 'flasche' });
    expect(cookWith(bottles(2), [counted], [wineWithoutFill])).toEqual([
      expect.objectContaining({ amount: 2, unit: 'flasche', pantryItemId: id(42), take: 2 }),
    ]);
  });
});

describe('planConsumption with measures (K5, ADR-057)', () => {
  const food = (foodId: string, measures?: Food['measures']): Food => ({
    id: foodId,
    name: foodId,
    synonyms: [],
    aisle: 'kuehlregal',
    season: [],
    available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    diet: 'vegan',
    ...(measures === undefined ? {} : { measures }),
  });
  const cook = (ingredient: Recipe['ingredients'][number], pantry: PantryItem[], foods: Food[]) =>
    planConsumption({
      entry,
      recipe: {
        ...recipe,
        basis: { kind: 'fixed', amount: 1, unit: 'Topf' },
        ingredients: [ingredient],
      },
      pantry,
      foods,
      products: [],
      settings: defaultSettings,
    }).lines;

  it('takes grams of cream for ml', () => {
    const cream = item(10, { foodId: 'test-sahne', amount: 200, unit: 'g' });
    expect(
      cook(
        { amount: 100, unit: 'ml', name: 'Sahne', foodId: 'test-sahne' },
        [cream],
        [food('test-sahne', { gPerMl: 1 })],
      ),
    ).toEqual([expect.objectContaining({ pantryItemId: id(10), take: 100 })]);
  });

  it('takes grams of onion for pieces, nothing short', () => {
    const onions = item(10, { foodId: 'test-zwiebel', amount: 500, unit: 'g' });
    const lines = cook(
      { amount: 2, unit: 'stueck', name: 'Zwiebel', foodId: 'test-zwiebel' },
      [onions],
      [food('test-zwiebel', { gPerUnit: { stueck: 80 } })],
    );
    expect(lines).toEqual([expect.objectContaining({ pantryItemId: id(10), take: 160 })]);
    expect(lines[0]?.shortBy).toBeUndefined();
  });

  it('is short as before without a measure', () => {
    const cream = item(10, { foodId: 'test-x', amount: 200, unit: 'g' });
    expect(
      cook({ amount: 100, unit: 'ml', name: 'X', foodId: 'test-x' }, [cream], [food('test-x')]),
    ).toEqual([{ ingredientName: 'X', foodId: 'test-x', amount: 100, unit: 'ml', shortBy: 100 }]);
  });
});

describe('planConsumption with basic spices (M9, ADR-058)', () => {
  const salt: Food = {
    id: 'salz',
    name: 'Salz',
    synonyms: [],
    aisle: 'gewuerze',
    season: [],
    available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    diet: 'vegan',
  };
  const saltStock = item(10, { name: 'Salz', foodId: 'salz', amount: 500, unit: 'g' });
  const withSalt = (extra: Partial<Recipe> = {}): Recipe => ({
    ...recipe,
    basis: { kind: 'fixed', amount: 1, unit: 'Topf' },
    ingredients: [{ amount: 1, unit: 'tl', name: 'Salz', foodId: 'salz' }],
    ...extra,
  });
  const run = (r: Recipe, pantry: PantryItem[]) =>
    planConsumption({
      entry,
      recipe: r,
      pantry,
      foods: [salt],
      products: [],
      settings: defaultSettings,
    });

  it('takes no line for salt, nothing short, nothing unmatched', () => {
    expect(run(withSalt(), [saltStock])).toEqual({ lines: [], unmatched: [] });
    expect(run(withSalt(), []).lines).toEqual([]);
  });

  it('behaves as before when the recipe turned the tick off', () => {
    const lines = run(withSalt({ spicesBasic: false }), []).lines;
    expect(lines).toEqual([
      expect.objectContaining({ ingredientName: 'Salz', foodId: 'salz', shortBy: 1 }),
    ]);
  });
});

describe('planConsumption: the unit as counted (K12, ADR-073)', () => {
  const garlic: Food = {
    id: 'knoblauch',
    name: 'Knoblauch',
    synonyms: [],
    aisle: 'gemuese',
    season: [],
    available: [1],
    diet: 'vegan',
  };
  const garlicRecipe = (ingredient: Recipe['ingredients'][number]): Recipe => ({
    ...recipe,
    ingredients: [ingredient],
  });
  const run = (r: Recipe, pantry: PantryItem[]) =>
    planConsumption({
      entry: { ...entry, persons: 1 },
      recipe: r,
      pantry,
      foods: [garlic],
      products: [],
      settings: defaultSettings,
    }).lines;
  const stock = (extra: Partial<PantryItem>): PantryItem =>
    item(30, { name: 'Knoblauch', foodId: 'knoblauch', ...extra });

  it('takes 3 Knoblauchzehen from 1 stueck: 0.24 of it, nothing short', () => {
    const lines = run(garlicRecipe({ amount: 3, name: 'Knoblauchzehen', foodId: 'knoblauch' }), [
      stock({ amount: 1, unit: 'stueck' }),
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ pantryItemId: id(30), take: 0.24 });
    expect(lines[0]?.shortBy).toBeUndefined();
  });

  it('takes 2 zehe from 5 garlic without a unit, which count as zehe', () => {
    const lines = run(
      garlicRecipe({ amount: 2, unit: 'zehe', name: 'Knoblauch', foodId: 'knoblauch' }),
      [stock({ amount: 5 })],
    );
    expect(lines[0]).toMatchObject({ pantryItemId: id(30), take: 2 });
    expect(lines[0]?.shortBy).toBeUndefined();
  });
});

// Tests that the shopping list refills the minimum stock: closed packs, opened rest for recipes, salt without minimum (V10, ADR-053).
import { describe, expect, it } from 'vitest';
import type { Food, KeepStock, PantryItem, PlanEntry, Product, Recipe } from './schema.ts';
import { calcFamily, keepTarget } from './shopping-keep.ts';
import { defaultSettings } from './settings.ts';
import { buildShoppingList } from './shopping.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const food = (foodId: string, name: string, keep?: KeepStock): Food => ({
  id: foodId,
  name,
  synonyms: [],
  aisle: 'kuehlregal',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegetarian',
  ...(keep === undefined ? {} : { keep }),
});
const milk = food('milch', 'Milch', { min: 2, unit: 'packung' });
const milkProduct: Product = {
  id: id(1),
  name: 'Vollmilch 1 l',
  foodId: 'milch',
  eans: [],
  pack: { amount: 1000, unit: 'ml' },
  packUnit: 'packung',
  prices: [],
};
const recipe = (ingredients: Recipe['ingredients']): Recipe => ({
  id: id(2),
  status: 'approved',
  title: 'Pudding',
  basis: { kind: 'fixed', amount: 1, unit: 'Topf' },
  ingredients,
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});
const entry: PlanEntry = {
  id: id(3),
  date: '2026-11-24',
  mealId: 'abend',
  recipeId: id(2),
  persons: 2,
  cooked: false,
};
let next = 100;
const stock = (extra: Partial<PantryItem>): PantryItem => ({
  id: id((next += 1)),
  name: 'Vorrat',
  locationId: 'kuehlschrank',
  ...extra,
});
const milkStock = (amount: number): PantryItem =>
  stock({ name: 'Milch', foodId: 'milch', productId: milkProduct.id, amount, unit: 'ml' });
const build = (input: {
  foods: Food[];
  pantry: PantryItem[];
  recipes?: Recipe[];
  products?: Product[];
}) =>
  buildShoppingList({
    from: '2026-11-23',
    to: '2026-11-29',
    plan: input.recipes === undefined ? [] : [entry],
    recipes: input.recipes ?? [],
    pantry: input.pantry,
    products: input.products ?? [milkProduct],
    foods: input.foods,
    settings: defaultSettings,
  });

describe('buildShoppingList with a minimum stock', () => {
  it('refills milk without a recipe: one opened pack → 2 packs, marked keep', () => {
    const lines = build({ foods: [milk], pantry: [milkStock(600)] });
    expect(lines).toEqual([
      expect.objectContaining({
        key: 'milch|volume',
        name: 'Milch',
        amount: 2,
        unit: 'l',
        packs: 2,
        productId: milkProduct.id,
        recipeIds: [],
        keep: true,
      }),
    ]);
  });

  it('takes a recipe of 500 ml from the opened rest: 2 closed + 600 ml → no line', () => {
    const recipes = [recipe([{ amount: 500, unit: 'ml', name: 'Milch', foodId: 'milch' }])];
    expect(build({ foods: [milk], pantry: [milkStock(2600)], recipes })).toEqual([]);
  });

  it('buys one pack for a recipe of 1 l: 2 closed + 600 ml → 1 pack', () => {
    const recipes = [recipe([{ amount: 1, unit: 'l', name: 'Milch', foodId: 'milch' }])];
    const [line] = build({ foods: [milk], pantry: [milkStock(2600)], recipes });
    expect(line).toMatchObject({ amount: 400, unit: 'ml', packs: 1, recipeIds: [id(2)] });
    expect(line?.keep).toBeUndefined();
  });

  it('adds the refill to the recipe need: 1 l with nothing in stock → 3 packs', () => {
    const recipes = [recipe([{ amount: 1, unit: 'l', name: 'Milch', foodId: 'milch' }])];
    const [line] = build({ foods: [milk], pantry: [], recipes });
    expect(line).toMatchObject({ amount: 3, unit: 'l', packs: 3, keep: true });
  });

  it('refills a mass: Butter 500 g, 200 g there → 300 g', () => {
    const butter = food('butter', 'Butter', { min: 500, unit: 'g' });
    const pantry = [stock({ foodId: 'butter', amount: 200, unit: 'g' })];
    expect(build({ foods: [butter], pantry, products: [] })).toEqual([
      expect.objectContaining({ key: 'butter|mass', amount: 300, unit: 'g', keep: true }),
    ]);
  });

  it('refills packs without a product fill in packs', () => {
    const soap = food('spuelmittel', 'Spülmittel', { min: 2, unit: 'flasche' });
    const pantry = [stock({ foodId: 'spuelmittel', amount: 1, unit: 'flasche' })];
    expect(build({ foods: [soap], pantry, products: [] })).toEqual([
      expect.objectContaining({ key: 'spuelmittel|flasche', amount: 1, unit: 'flasche' }),
    ]);
  });

  it('drops the recipe line of salt kept without minimum when an item is there', () => {
    const salt = food('salz', 'Salz', {});
    const recipes = [recipe([{ amount: 1, unit: 'tl', name: 'Salz', foodId: 'salz' }])];
    const pantry = [stock({ foodId: 'salz' })];
    expect(build({ foods: [salt], pantry, recipes })).toEqual([]);
  });

  it('adds salt without amount when nothing is there, one pack with a product', () => {
    const salt = food('salz', 'Salz', {});
    expect(build({ foods: [salt], pantry: [], products: [] })).toEqual([
      expect.objectContaining({ key: 'salz|-', name: 'Salz', recipeIds: [], keep: true }),
    ]);
    expect(build({ foods: [salt], pantry: [], products: [] })[0]?.amount).toBeUndefined();
    const box: Product = {
      ...milkProduct,
      id: id(4),
      foodId: 'salz',
      pack: { amount: 500, unit: 'g' },
    };
    expect(build({ foods: [salt], pantry: [], products: [box] })).toEqual([
      expect.objectContaining({ key: 'salz|mass', amount: 500, packs: 1, keep: true }),
    ]);
  });

  it('leaves a food without keep as before', () => {
    const plain = food('milch', 'Milch');
    const recipes = [recipe([{ amount: 1, unit: 'l', name: 'Milch', foodId: 'milch' }])];
    const [line] = build({ foods: [plain], pantry: [milkStock(600)], recipes });
    expect(line).toMatchObject({ amount: 400, unit: 'ml', packs: 1 });
    expect(line?.keep).toBeUndefined();
  });
});

describe('minimum stock over measures (K8)', () => {
  const drink = { ...food('milch', 'Milch', { min: 1, unit: 'l' }), measures: { gPerMl: 1.03 } };
  const pantry = [stock({ foodId: 'milch', amount: 500, unit: 'g' })];

  it('counts 500 g of milk as about 485.4 ml of the 1 l minimum', () => {
    const target = keepTarget(drink, pantry, []);
    expect(target?.closed).toBeCloseTo(485.44, 1);
    expect(target?.min).toBe(1000);
  });

  it('buys about 515 ml, not 1 l', () => {
    const [line] = build({ foods: [drink], pantry, products: [] });
    expect(line?.unit).toBe('ml');
    expect(line?.amount).toBeCloseTo(514.56, 1);
  });

  it('without a measure the stock of another family still counts as nothing', () => {
    const plain = food('unbekannt', 'Unbekannt', { min: 1, unit: 'l' });
    const rest = [stock({ foodId: 'unbekannt', amount: 500, unit: 'g' })];
    expect(keepTarget(plain, rest, [])?.closed).toBe(0);
  });
});

describe('calcFamily: the unit it is bought in (K11, ADR-073)', () => {
  const garlic = food('knoblauch', 'Knoblauch');
  const pantry: PantryItem[] = [
    {
      id: id(50),
      name: 'Knoblauch',
      locationId: 'vorratsschrank',
      foodId: 'knoblauch',
      amount: 100,
      unit: 'g',
    },
  ];
  const fill: Product = {
    id: id(51),
    name: 'Knoblauch Netz',
    foodId: 'knoblauch',
    eans: [],
    pack: { amount: 3, unit: 'stueck' },
    prices: [],
  };

  it('takes the buying unit before the first pantry item', () => {
    expect(calcFamily('knoblauch', ['zehe'], { food: garlic, pantry, products: [] })).toBe(
      'stueck',
    );
  });

  it('lets the fill of a product win over the buying unit', () => {
    const milled = { ...fill, pack: { amount: 200, unit: 'g' as const } };
    expect(calcFamily('knoblauch', ['zehe'], { food: garlic, pantry, products: [milled] })).toBe(
      'mass',
    );
  });

  it('falls back when a need does not convert', () => {
    expect(calcFamily('knoblauch', ['el'], { food: garlic, pantry, products: [] })).toBe('mass');
  });
});

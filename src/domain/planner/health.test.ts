// Tests the health rules with invented recipes and foods from the catalog; amounts per person, minGrams 30 (P30, ADR-051).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../foods/catalog.de.ts';
import type { Ingredient, Recipe, Settings } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import { countWeek, healthReasons, recipeHealth, weekBalance, weekOf } from './health.ts';
import type { RecipeHealth } from './types.ts';

const FOODS = new Map(foodCatalog.map((food) => [food.id, food]));
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const line = (foodId: string, amount?: number, unit?: Ingredient['unit']): Ingredient => ({
  foodId,
  name: foodId,
  ...(amount === undefined ? {} : { amount }),
  ...(unit === undefined ? {} : { unit }),
});
const recipe = (n: number, title: string, ingredients: Ingredient[]): Recipe => ({
  id: id(n),
  status: 'approved',
  title,
  basis: { kind: 'person' },
  ingredients,
  steps: ['Kochen.'],
  totalMinutes: 30,
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

const BOLOGNESE = recipe(1, 'Bolognese', [
  line('rinderhack', 125, 'g'),
  line('spaghetti', 100, 'g'),
  line('zwiebel', 1),
  line('tomatenmark', 2, 'el'),
]);
const LACHS = recipe(2, 'Lachs', [line('lachs', 150, 'g'), line('vollkornreis', 100, 'g')]);
const LINSENSUPPE = recipe(3, 'Linsensuppe', [line('linsen', 60, 'g')]);
const RECIPES = new Map([BOLOGNESE, LACHS, LINSENSUPPE].map((r) => [r.id, r]));
const health = (r: Recipe): RecipeHealth => recipeHealth(r, FOODS, 30);

describe('recipeHealth', () => {
  it('counts meat, vegetables and main ingredients of a Bolognese', () => {
    expect(health(BOLOGNESE)).toEqual({
      meat: true,
      fish: false,
      legumes: false,
      veg: 1,
      main: 3,
      wholegrain: undefined,
    });
  });

  it('anchovies season a Caesar salad, they make no fish dish', () => {
    const caesar = recipe(4, 'Caesar-Salat', [
      line('anchovis', 10, 'g'),
      line('roemersalat', 80, 'g'),
      line('parmesan', 20, 'g'),
    ]);
    expect(health(caesar).fish).toBe(false);
  });

  it('a little bacon is no meat dish, bacon without amount is', () => {
    expect(health(recipe(5, 'Pasta mit Speck', [line('speck', 20, 'g')])).meat).toBe(false);
    expect(health(recipe(6, 'Pasta mit Speck', [line('speck')])).meat).toBe(true);
  });

  it('a fixed basis always counts', () => {
    const fixed = {
      ...recipe(7, 'Speckkuchen', [line('speck', 20, 'g')]),
      basis: { kind: 'fixed' },
    };
    expect(health(fixed as Recipe).meat).toBe(true);
  });

  it('finds legumes, fish and whole grain', () => {
    expect(health(LINSENSUPPE).legumes).toBe(true);
    expect(health(LACHS)).toMatchObject({ fish: true, wholegrain: 'Vollkornreis' });
  });
});

describe('weekOf', () => {
  it('starts on the weekday of the settings', () => {
    expect(weekOf('2026-11-25', 1)).toEqual({ from: '2026-11-23', to: '2026-11-29' });
    expect(weekOf('2026-11-25', 7)).toEqual({ from: '2026-11-22', to: '2026-11-28' });
  });
});

const ENTRIES = [
  { id: id(101), date: '2026-11-23', recipeId: BOLOGNESE.id },
  { id: id(102), date: '2026-11-24', recipeId: LACHS.id },
  { id: id(103), date: '2026-11-25' },
  { id: id(104), date: '2026-11-30', recipeId: BOLOGNESE.id },
];
const week = { recipes: RECIPES, foods: FOODS, settings: defaultSettings, date: '2026-11-25' };

describe('countWeek', () => {
  it('counts dishes of the plan week, not leftovers and not the next week', () => {
    expect(countWeek({ ...week, entries: ENTRIES })).toEqual({ meat: 1, fish: 1, legumes: 0 });
  });

  it('leaves out the entry being changed', () => {
    expect(countWeek({ ...week, entries: ENTRIES, exceptId: id(101) })).toEqual({
      meat: 0,
      fish: 1,
      legumes: 0,
    });
  });
});

describe('healthReasons', () => {
  const none: RecipeHealth = {
    meat: false,
    fish: false,
    legumes: false,
    veg: 0,
    main: 0,
    wholegrain: undefined,
  };
  const zero = { meat: 0, fish: 0, legumes: 0 };
  const codes = (
    h: Partial<RecipeHealth>,
    w: Partial<typeof zero>,
    s: Settings = defaultSettings,
  ) => healthReasons({ ...none, ...h }, { ...zero, ...w }, s).map((r) => [r.code, r.points]);

  it('takes points off above the limit and adds them for what is missing', () => {
    expect(codes({ meat: true }, { meat: 2 })).toEqual([['too-much-meat', -40]]);
    expect(codes({ fish: true }, { fish: 0 })).toEqual([['fish-missing', 25]]);
    expect(codes({ fish: true }, { fish: 2 })).toEqual([['too-much-fish', -40]]);
    expect(codes({ legumes: true }, { legumes: 0 })).toEqual([['legumes-missing', 25]]);
    expect(codes({ meat: true }, { meat: 1 })).toEqual([]);
  });

  it('gives points for the share of vegetables and for whole grain', () => {
    expect(codes({ veg: 2, main: 4 }, {})).toEqual([['vegetables', 8]]);
    expect(codes({ wholegrain: 'Vollkornreis' }, {})).toEqual([['wholegrain', 10]]);
  });

  it('gives nothing when the rules are off', () => {
    const off = { ...defaultSettings, health: { ...defaultSettings.health, on: false } };
    expect(codes({ meat: true, veg: 2, main: 2 }, { meat: 5 }, off)).toEqual([]);
  });
});

describe('weekBalance', () => {
  const meat = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      date: `2026-11-2${String(3 + i)}`,
      recipeId: BOLOGNESE.id,
    }));

  it('marks what is short and what is over', () => {
    expect(weekBalance({ ...week, entries: meat(2) })).toMatchObject({
      count: { meat: 2, fish: 0, legumes: 0 },
      meatOver: false,
      fishShort: true,
      fishOver: false,
      legumesShort: true,
    });
    expect(weekBalance({ ...week, entries: meat(3) }).meatOver).toBe(true);
  });
});

// Tests for the nutrients of a recipe and per portion (M13, ADR-060).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../foods/catalog.de.ts';
import type { Food } from '../model/schema.ts';
import { perPortion, recipeNutrition } from './recipe.ts';

const foods = new Map<string, Food>(foodCatalog.map((food) => [food.id, food]));

describe('recipeNutrition', () => {
  it('scales the values per 100 g to the grams', () => {
    const { total, missing } = recipeNutrition(
      [{ name: 'Kartoffeln', amount: 200, unit: 'g', foodId: 'kartoffel' }],
      foods,
    );
    expect(total.kcal).toBeCloseTo(166);
    expect(missing).toEqual([]);
  });
  it('converts pieces over the measures of the food', () => {
    const { total } = recipeNutrition(
      [{ name: 'Zwiebel', amount: 1, unit: 'stueck', foodId: 'zwiebel' }],
      foods,
    );
    expect(total.kcal).toBeCloseTo((34 * 80) / 100);
  });
  it('takes a count without unit as pieces', () => {
    const { total } = recipeNutrition([{ name: 'Zwiebel', amount: 2, foodId: 'zwiebel' }], foods);
    expect(total.kcal).toBeCloseTo((34 * 160) / 100);
  });
  it('lists an ingredient with amount but without food, once', () => {
    const { total, missing } = recipeNutrition(
      [
        { name: 'Zauberpulver', amount: 5, unit: 'g' },
        { name: 'Zauberpulver', amount: 2, unit: 'g' },
      ],
      foods,
    );
    expect(missing).toEqual(['Zauberpulver']);
    expect(total.kcal).toBe(0);
  });
  it('lists a food without values and one without conversion', () => {
    const own = foods.get('kartoffel');
    if (own === undefined) throw new Error('catalog');
    const { missing } = recipeNutrition(
      [
        { name: 'Eigenes', amount: 100, unit: 'g', foodId: 'eigenes' },
        { name: 'Kartoffeln', amount: 1, unit: 'bund', foodId: 'kartoffel' },
      ],
      new Map([...foods, ['eigenes', { ...own, id: 'eigenes', household: true }]]),
    );
    expect(missing).toEqual(['Eigenes', 'Kartoffeln']);
  });
  it('leaves out an ingredient without amount, neither summed nor missing', () => {
    const { total, missing } = recipeNutrition([{ name: 'Salz', foodId: 'salz' }], foods);
    expect(total.salt).toBe(0);
    expect(missing).toEqual([]);
  });
});

describe('recipeNutrition and own values (M16)', () => {
  const kartoffel = foods.get('kartoffel');
  if (kartoffel === undefined) throw new Error('catalog');
  const ingredients = [
    { name: 'Kartoffeln', amount: 100, unit: 'g' as const, foodId: 'kartoffel' },
  ];
  it('is not own with BLS values', () => {
    expect(recipeNutrition(ingredients, foods).own).toBe(false);
  });
  it('is own and calculates with the own values', () => {
    const nutrients = {
      kcal: 10,
      protein: 1,
      fat: 1,
      satFat: 0,
      carbs: 1,
      sugar: 0,
      fiber: 1,
      salt: 0,
    };
    const result = recipeNutrition(
      ingredients,
      new Map([['kartoffel', { ...kartoffel, nutrients }]]),
    );
    expect(result.own).toBe(true);
    expect(result.total.kcal).toBeCloseTo(10);
  });
});

describe('perPortion', () => {
  it('divides every value', () => {
    const { total } = recipeNutrition(
      [{ name: 'Kartoffeln', amount: 400, unit: 'g', foodId: 'kartoffel' }],
      foods,
    );
    expect(perPortion(total, 4).kcal).toBeCloseTo(83);
  });
});

describe('recipeNutrition: the unit as counted (K12, ADR-073)', () => {
  it('counts 3 Knoblauchzehen as 12 g', () => {
    const { total } = recipeNutrition(
      [{ name: 'Knoblauchzehen', amount: 3, foodId: 'knoblauch' }],
      foods,
    );
    const one = recipeNutrition(
      [{ name: 'Knoblauch', amount: 100, unit: 'g', foodId: 'knoblauch' }],
      foods,
    );
    expect(total.kcal).toBeCloseTo(one.total.kcal * 0.12);
  });
});

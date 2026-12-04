// Tests the food coverage count of a recipe collection (P24).
import { describe, expect, it } from 'vitest';
import type { Food } from '../model/schema.ts';
import { foodCoverage } from './coverage.ts';

const food = (id: string, name: string, synonyms: string[] = []): Food => ({
  id,
  name,
  synonyms,
  aisle: 'trockenware',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
});
const foods = [food('mehl', 'Mehl'), food('reis', 'Reis', ['basmatireis']), food('salz', 'Salz')];
const recipe = (...names: string[]): { ingredients: { name: string }[] } => ({
  ingredients: names.map((name) => ({ name })),
});

describe('foodCoverage', () => {
  it('counts the recognized ingredient names', () => {
    const recipes = [recipe('Mehl', 'Basmatireis'), recipe('Salz', 'Drachenfrucht')];
    expect(foodCoverage(recipes, foods)).toEqual({
      recipes: 2,
      ingredients: 4,
      matched: 3,
      percent: 75,
    });
  });

  it('rounds to one decimal and gives 0 without ingredients', () => {
    expect(foodCoverage([recipe('Mehl', 'Salz', 'Drachenfrucht')], foods).percent).toBe(66.7);
    expect(foodCoverage([], foods)).toEqual({ recipes: 0, ingredients: 0, matched: 0, percent: 0 });
  });
});

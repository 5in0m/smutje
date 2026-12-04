// Tests combined diets and the diet fit table (ADR-009).
import { describe, expect, it } from 'vitest';
import type { Diet, FoodDiet } from '../model/schema.ts';
import { combinedDiet, fitsDiet } from './diet.ts';

describe('combinedDiet', () => {
  it.each<[FoodDiet[], FoodDiet]>([
    [[], 'vegan'],
    [['vegan', 'vegetarian'], 'vegetarian'],
    [['vegetarian', 'fish'], 'fish'],
    [['fish', 'meat', 'vegan'], 'meat'],
  ])('%j → %s', (diets, expected) => {
    expect(combinedDiet(diets)).toBe(expected);
  });
});

describe('fitsDiet', () => {
  const table: Record<Diet, Record<FoodDiet, boolean>> = {
    all: { vegan: true, vegetarian: true, fish: true, meat: true },
    pescetarian: { vegan: true, vegetarian: true, fish: true, meat: false },
    vegetarian: { vegan: true, vegetarian: true, fish: false, meat: false },
    vegan: { vegan: true, vegetarian: false, fish: false, meat: false },
  };
  const pairs = (Object.keys(table) as Diet[]).flatMap((person) =>
    (Object.keys(table[person]) as FoodDiet[]).map((food): [Diet, FoodDiet, boolean] => [
      person,
      food,
      table[person][food],
    ]),
  );
  it.each(pairs)('%s isst %s → %s', (person, food, expected) => {
    expect(fitsDiet(food, person)).toBe(expected);
  });
});

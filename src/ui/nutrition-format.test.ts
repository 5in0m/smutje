// Tests for the display of nutrient values (M13).
import { describe, expect, it } from 'vitest';
import { formatNutrient, nutritionValues } from './nutrition-format.ts';

describe('formatNutrient', () => {
  it('rounds kcal to whole numbers', () => {
    expect(formatNutrient(539.6, 'kcal')).toBe('540');
    expect(formatNutrient(4.4, 'kcal')).toBe('4');
  });
  it('shows grams under 10 with one decimal and a comma', () => {
    expect(formatNutrient(2.14, 'g')).toBe('2,1');
    expect(formatNutrient(9.96, 'g')).toBe('10');
    expect(formatNutrient(0, 'g')).toBe('0,0');
  });
  it('rounds grams from 10 up to whole numbers', () => {
    expect(formatNutrient(21.6, 'g')).toBe('22');
    expect(formatNutrient(10, 'g')).toBe('10');
  });
});

describe('nutritionValues', () => {
  it('formats all eight values by key', () => {
    const values = nutritionValues({
      kcal: 540.2,
      protein: 22.3,
      fat: 18,
      satFat: 5,
      carbs: 60.4,
      sugar: 8.04,
      fiber: 6,
      salt: 2.1,
    });
    expect(values).toMatchObject({
      kcal: '540',
      protein: '22',
      fat: '18',
      carbs: '60',
      sugar: '8,0',
      fiber: '6,0',
      salt: '2,1',
    });
  });
});

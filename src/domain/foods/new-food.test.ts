// Tests the prefilled name of a new food from an ingredient (ADR-031).
import { describe, expect, it } from 'vitest';
import { foodNameFromIngredient } from './new-food.ts';

describe('foodNameFromIngredient', () => {
  it('trims and writes the first letter upper case', () => {
    expect(foodNameFromIngredient('  buchweizenmehl ')).toBe('Buchweizenmehl');
  });

  it('keeps a written name', () => {
    expect(foodNameFromIngredient('Shiitake-Pilze')).toBe('Shiitake-Pilze');
  });

  it('joins spaces and cuts to 60 characters', () => {
    expect(foodNameFromIngredient('grüner   \t spargel')).toBe('Grüner spargel');
    expect(foodNameFromIngredient('ä'.repeat(80))).toBe(`Ä${'ä'.repeat(59)}`);
  });
});

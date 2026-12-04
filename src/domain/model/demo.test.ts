// Tests the demo recipes and the generator: valid, repeatable, seed-dependent (ADR-008).
import { describe, expect, it } from 'vitest';
import { demoRecipes, generateRecipes } from './demo.ts';
import { validate } from './result.ts';
import { recipeDraftSchema } from './schema.ts';

describe('demoRecipes', () => {
  it('has the seven invented recipes', () => {
    expect(demoRecipes.map((r) => r.title)).toEqual([
      'Linsensuppe mit Möhren',
      'Kürbisrisotto',
      'Ofengemüse mit Feta',
      'Spaghetti mit Tomatensoße',
      'Grünkohl mit Kartoffeln',
      'Apfelpfannkuchen',
      'Haferkekse',
    ]);
  });

  it('uses amounts for one person, except the fixed-size cookies', () => {
    expect(demoRecipes.slice(0, 6).every((r) => r.basis.kind === 'person')).toBe(true);
    expect(demoRecipes[6]?.basis).toEqual({ kind: 'fixed', amount: 24, unit: 'Stück' });
  });

  it('shows groups, a range and an ingredient without an amount', () => {
    const all = demoRecipes.flatMap((r) => r.ingredients);
    expect(all.some((i) => i.group !== undefined)).toBe(true);
    expect(all.some((i) => i.amount === 2 && i.amountMax === 3)).toBe(true);
    expect(all.some((i) => i.name === 'Salz' && i.amount === undefined)).toBe(true);
  });
});

describe('generateRecipes', () => {
  it('makes 5000 valid recipes', () => {
    const recipes = generateRecipes(5000, 7);
    expect(recipes).toHaveLength(5000);
    expect(recipes.every((r) => validate(recipeDraftSchema, r).ok)).toBe(true);
  });

  it('numbers the titles and is repeatable per seed', () => {
    const recipes = generateRecipes(50, 7);
    expect(recipes[0]?.title).toBe('Bunter Gratin 1');
    expect(recipes[49]?.title.endsWith(' 50')).toBe(true);
    expect(generateRecipes(50, 7)).toEqual(recipes);
    expect(generateRecipes(50, 8)).not.toEqual(recipes);
  });
});

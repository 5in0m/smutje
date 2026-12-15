// Tests the choices of the „Verbraucht“ sheet with fixed items (V9).
import { describe, expect, it } from 'vitest';
import type { PantryItem, Product } from '../domain/model/schema.ts';
import {
  consumeOffer,
  packOffer,
  consumeProblem,
  leftChoice,
  unitChoices,
} from './consume-form.ts';
import { de } from './i18n/de.ts';
import { pantryAmount } from './pantry-form.ts';

const item = (extra: Partial<PantryItem>): PantryItem => ({
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Zutat',
  locationId: 'kuehlschrank',
  ...extra,
});
const recipeId = '00000000-0000-4000-8000-000000000009';

describe('consumeOffer', () => {
  it('offers fractions and an amount for a pack, fractions for a leftover, nothing for no quantity', () => {
    expect(consumeOffer(item({ amount: 500, unit: 'g' }))).toEqual({
      fractions: true,
      amount: true,
    });
    expect(consumeOffer(item({ amount: 2 }))).toEqual({ fractions: true, amount: false });
    expect(consumeOffer(item({ leftover: { recipeId, portions: 2 } }))).toEqual({
      fractions: true,
      amount: false,
    });
    expect(consumeOffer(item({}))).toEqual({ fractions: false, amount: false });
  });
});

describe('unitChoices', () => {
  it('starts with the unit of the item and adds its partner of the family', () => {
    expect(unitChoices('kg')).toEqual(['kg', 'g']);
    expect(unitChoices('ml')).toEqual(['ml', 'l']);
    expect(unitChoices('zehe')).toEqual(['zehe']);
    expect(unitChoices(undefined)).toEqual([]);
  });
});

describe('leftChoice', () => {
  it('reads a decimal comma and refuses empty, zero and text', () => {
    expect(leftChoice('0,3', 'kg')).toEqual({ kind: 'left', amount: 0.3, unit: 'kg' });
    expect(leftChoice(' 250 ', 'g')).toEqual({ kind: 'left', amount: 250, unit: 'g' });
    expect(leftChoice('', 'g')).toBeUndefined();
    expect(leftChoice('0', 'g')).toBeUndefined();
    expect(leftChoice('viel', 'g')).toBeUndefined();
  });
});

describe('texts', () => {
  it('names too much, else asks for an amount', () => {
    expect(consumeProblem({ error: 'invalid', findings: [{ code: 'too-much' }] })).toBe(
      'Mehr als im Vorrat.',
    );
    expect(consumeProblem({ error: 'invalid', findings: [{ code: 'unit-family' }] })).toBe(
      de.findings.amount,
    );
    expect(consumeProblem(undefined)).toBe(de.findings.amount);
  });

  it('counts a leftover in portions', () => {
    expect(pantryAmount(item({ leftover: { recipeId, portions: 1 } }))).toBe('1 Portion');
    expect(pantryAmount(item({ leftover: { recipeId, portions: 3 } }))).toBe('3 Portionen');
  });
});

describe('packOffer', () => {
  const wine: Product = {
    id: '00000000-0000-4000-8000-000000000005',
    name: 'Testwein',
    eans: [],
    prices: [],
    packUnit: 'flasche',
    pack: { amount: 750, unit: 'ml' },
  };

  it('offers „1 Flasche“ with a whole bottle and counts the fractions for the open one', () => {
    expect(packOffer(item({ amount: 1050, unit: 'ml' }), wine)).toEqual({
      label: '1 Flasche',
      fillOpen: true,
    });
  });

  it('offers nothing without a product or with only an open rest', () => {
    expect(packOffer(item({ amount: 1050, unit: 'ml' }), undefined)).toBeUndefined();
    expect(packOffer(item({ amount: 300, unit: 'ml' }), wine)).toBeUndefined();
  });
});

// Tests which ingredients count as the household's basic spices and when a recipe skips them (M9, ADR-058).
import { describe, expect, it } from 'vitest';
import { isBasicSpice, skipsSpice } from './spices.ts';

const salt = { aisle: 'gewuerze' as const };

describe('isBasicSpice', () => {
  it('takes the aisle Gewürze by default', () => {
    expect(isBasicSpice(salt)).toBe(true);
  });
  it('never takes fresh herbs by default', () => {
    expect(isBasicSpice({ aisle: 'kraeuter' })).toBe(false);
  });
  it('lets the own choice win over the aisle', () => {
    expect(isBasicSpice({ aisle: 'gewuerze', basic: false })).toBe(false);
    expect(isBasicSpice({ aisle: 'gemuese', basic: true })).toBe(true);
  });
  it('is false for an unknown food', () => {
    expect(isBasicSpice(undefined)).toBe(false);
  });
});

describe('skipsSpice', () => {
  it('skips by default', () => {
    expect(skipsSpice({}, salt)).toBe(true);
  });
  it('skips nothing when the recipe turned the tick off', () => {
    expect(skipsSpice({ spicesBasic: false }, salt)).toBe(false);
  });
});

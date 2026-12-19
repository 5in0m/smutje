// Tests packsOfFields: packs for a need by the product fields of a shopping line (E22, ADR-075).
import { describe, expect, it } from 'vitest';
import { packsOfFields } from './shopping-product.ts';

describe('packsOfFields', () => {
  it('counts by the fill', () => {
    expect(packsOfFields({ amount: 1, unit: 'kg' }, { pack: { amount: 500, unit: 'g' } })).toBe(2);
  });

  it('counts whole packs in the count unit', () => {
    expect(packsOfFields({ amount: 2.5, unit: 'flasche' }, { packUnit: 'flasche' })).toBe(3);
    expect(packsOfFields({ amount: 2, unit: 'packung' }, {})).toBe(2);
  });

  it('is undefined for another unit without fill', () => {
    expect(packsOfFields({ amount: 500, unit: 'g' }, { packUnit: 'flasche' })).toBeUndefined();
  });
});

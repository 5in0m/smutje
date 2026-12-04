// Tests the helpers for household articles (P29, ADR-049).
import { describe, expect, it } from 'vitest';
import { householdDefaults, isHousehold, recipeFoods, withoutHousehold } from './household.ts';

interface Item {
  id: string;
  household?: true;
}
const milch: Item = { id: 'milch' };
const ei: Item = { id: 'ei' };
const toilettenpapier: Item = { id: 'toilettenpapier', household: true };

describe('household articles', () => {
  it('leaves only foods for recipes, in the given order', () => {
    expect(recipeFoods([toilettenpapier, milch])).toEqual([milch]);
    expect(recipeFoods([milch, ei])).toEqual([milch, ei]);
  });

  it('knows a household article only by the field', () => {
    expect(isHousehold(milch)).toBe(false);
    expect(isHousehold(toilettenpapier)).toBe(true);
  });

  it('drops items that name a household article, keeps those without food', () => {
    const items = [{ foodId: 'milch' }, { foodId: 'toilettenpapier' }, {}, { foodId: 'eigen' }];
    expect(withoutHousehold(items, [milch, toilettenpapier])).toEqual([
      { foodId: 'milch' },
      {},
      { foodId: 'eigen' },
    ]);
  });

  it('fills unused fields with no season, all year and vegan', () => {
    const defaults = householdDefaults();
    expect(defaults.available).toHaveLength(12);
    expect(defaults).toEqual({ season: [], available: defaults.available, diet: 'vegan' });
    expect(householdDefaults().available).not.toBe(defaults.available);
  });
});

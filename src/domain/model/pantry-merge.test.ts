// Tests which pantry entries merge and what the merged entry holds (K9).
import { describe, expect, it } from 'vitest';
import { mergeGroups, mergeItems } from './pantry-merge.ts';
import type { PantryItem } from './schema.ts';

const item = (n: number, extra: Partial<PantryItem> = {}): PantryItem => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  name: 'Milch',
  foodId: 'milch',
  amount: 1,
  unit: 'l',
  locationId: 'kuehlschrank',
  ...extra,
});

describe('mergeGroups', () => {
  it('groups equal entries by id and drops single ones', () => {
    const groups = mergeGroups([item(3), item(1), item(2), item(4, { foodId: 'butter' })]);
    expect(groups.map((group) => group.map((entry) => entry.id.slice(-1)))).toEqual([
      ['1', '2', '3'],
    ]);
  });

  it('keeps another location, another product, leftovers and photos apart', () => {
    const groups = mergeGroups([
      item(1),
      item(2, { locationId: 'keller' }),
      item(3, { productId: '00000000-0000-4000-8000-0000000000aa' }),
      item(4, { leftover: { recipeId: '00000000-0000-4000-8000-0000000000bb', portions: 2 } }),
      item(5, { photoId: '00000000-0000-4000-8000-0000000000cc' }),
    ]);
    expect(groups).toEqual([]);
  });
});

describe('mergeItems', () => {
  it('sums to the first entry with the earliest best-before', () => {
    const merged = mergeItems(
      [item(1), item(2, { bestBefore: '2026-12-10' }), item(3, { bestBefore: '2026-12-05' })],
      {},
    );
    expect(merged).toEqual(item(1, { amount: 3, bestBefore: '2026-12-05' }));
  });

  it('converts into the unit of the first entry', () => {
    const merged = mergeItems(
      [item(1), item(2), item(3), item(4, { amount: 500, unit: 'ml' })],
      {},
    );
    expect(merged?.amount).toBe(3.5);
    expect(merged?.unit).toBe('l');
  });

  it('rounds to three decimals', () => {
    expect(mergeItems([item(1, { amount: 0.1 }), item(2, { amount: 0.2 })], {})?.amount).toBe(0.3);
  });

  it('is undefined without an amount or without a conversion', () => {
    expect(mergeItems([item(1), item(2, { amount: undefined })], {})).toBeUndefined();
    expect(mergeItems([item(1), item(2, { amount: 2, unit: 'stueck' })], {})).toBeUndefined();
  });
});

describe('mergeItems with a count without unit (K12, ADR-073)', () => {
  it('adds 2 onions without unit and 1 stueck: 3, unit of the first', () => {
    const a = item(1, { name: 'Zwiebel', foodId: 'zwiebel', amount: 2 });
    delete a.unit;
    const b = item(2, { name: 'Zwiebel', foodId: 'zwiebel', amount: 1, unit: 'stueck' });
    const merged = mergeItems([b, a], {});
    expect(merged?.amount).toBe(3);
    expect(merged?.unit).toBeUndefined();
  });
});

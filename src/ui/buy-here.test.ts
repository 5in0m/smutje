// Tests „Kaufe ich bei“: which stores carry a target, comparing the choice (L4, ADR-076).
import { describe, expect, it } from 'vitest';
import type { Store } from '../domain/model/schema.ts';
import { carriedBy, sameStores } from './buy-here.ts';

const store = (id: string, name: string, foodIds: string[], productIds?: string[]): Store => ({
  id,
  name,
  aisleOrder: [],
  foodIds,
  ...(productIds === undefined ? {} : { productIds }),
});
const stores = [
  store('s2', 'Rewe', ['apfel'], ['p1']),
  store('s1', 'Aldi', ['apfel', 'birne']),
  store('s3', 'Lidl', [], ['p1', 'p2']),
];

describe('carriedBy', () => {
  it('lists the stores of a product by name', () => {
    expect(carriedBy({ kind: 'product', id: 'p1' }, stores)).toEqual(['s3', 's2']);
    expect(carriedBy({ kind: 'product', id: 'p9' }, stores)).toEqual([]);
  });
  it('lists the stores of a food by name', () => {
    expect(carriedBy({ kind: 'food', id: 'apfel' }, stores)).toEqual(['s1', 's2']);
  });
});

describe('sameStores', () => {
  it('ignores the order', () => {
    expect(sameStores(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameStores([], [])).toBe(true);
  });
  it('sees a difference', () => {
    expect(sameStores(['a'], ['a', 'b'])).toBe(false);
    expect(sameStores(['a', 'b'], ['a', 'c'])).toBe(false);
  });
});

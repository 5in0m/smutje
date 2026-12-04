// Tests the pure functions on the pantry snapshot of the device (ADR-011, ADR-017).
import { describe, expect, it } from 'vitest';
import type { PantrySnapshot } from '../../domain/contract/pantry.ts';
import type { PantryItem, Product } from '../../domain/model/schema.ts';
import { defaultSettings } from '../../domain/model/settings.ts';
import {
  pantryOf,
  productOf,
  withPantryItem,
  withProduct,
  withoutPantryItem,
  withoutProduct,
} from './pantry-area.ts';

const item = (n: number, name: string, extra: Partial<PantryItem> = {}): PantryItem => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  name,
  locationId: 'vorratsschrank',
  ...extra,
});

const withThree = (): PantrySnapshot => ({
  format: 1,
  seq: 7,
  settings: defaultSettings,
  invalid: 1,
  basketCodes: [],
  items: [
    { item: item(1, 'Butter'), version: 1 },
    { item: item(2, 'Linsen'), version: 3 },
    { item: item(3, 'Zwiebeln'), version: 2 },
  ],
  products: [],
});

const names = (s: PantrySnapshot): string[] => s.items.map((entry) => entry.item.name);
const sameOutside = (a: PantrySnapshot, b: PantrySnapshot): void => {
  expect(b.seq).toBe(a.seq);
  expect(b.invalid).toBe(a.invalid);
  expect(b.settings).toEqual(a.settings);
};

describe('pantryOf', () => {
  it('finds an item with its version', () => {
    const found = pantryOf(withThree(), item(2, '').id);
    expect(found?.item.name).toBe('Linsen');
    expect(found?.version).toBe(3);
  });

  it('returns nothing for an unknown id', () => {
    expect(pantryOf(withThree(), 'missing')).toBeUndefined();
  });
});

describe('withPantryItem', () => {
  it('sorts a new item by name in German order', () => {
    const before = withThree();
    const after = withPantryItem(before, item(4, 'Äpfel'), 1);
    expect(names(after)).toEqual(['Äpfel', 'Butter', 'Linsen', 'Zwiebeln']);
    sameOutside(before, after);
  });

  it('replaces an item with the same id and keeps the count', () => {
    const before = withThree();
    const after = withPantryItem(before, item(2, 'Rote Linsen'), 4);
    expect(after.items).toHaveLength(3);
    expect(names(after)).toEqual(['Butter', 'Rote Linsen', 'Zwiebeln']);
    expect(pantryOf(after, item(2, '').id)?.version).toBe(4);
    sameOutside(before, after);
  });

  it('orders equal names by id and leaves the input alone', () => {
    const before = withThree();
    const after = withPantryItem(before, item(0, 'Linsen'), 1);
    expect(after.items.map((entry) => entry.item.id.slice(-1))).toEqual(['1', '0', '2', '3']);
    expect(before.items).toHaveLength(3);
  });
});

describe('withoutPantryItem', () => {
  it('removes the item', () => {
    const before = withThree();
    const after = withoutPantryItem(before, item(2, '').id);
    expect(names(after)).toEqual(['Butter', 'Zwiebeln']);
    sameOutside(before, after);
  });

  it('ignores an unknown id', () => {
    const before = withThree();
    expect(withoutPantryItem(before, 'missing').items).toHaveLength(3);
  });
});

const product = (n: number, name: string): Product => ({
  id: `00000000-0000-4000-8000-00000000010${String(n)}`,
  name,
  eans: [],
  prices: [],
});

describe('products on the device', () => {
  it('inserts in German order, replaces by id, finds and removes, and leaves the items alone', () => {
    const before = withThree();
    let after = withProduct(before, product(1, 'Spaghetti'), 1);
    after = withProduct(after, product(2, 'Äpfel aus dem Glas'), 1);
    after = withProduct(after, product(1, 'Spaghetti Nr. 5'), 2);
    expect(after.products.map((entry) => entry.product.name)).toEqual([
      'Äpfel aus dem Glas',
      'Spaghetti Nr. 5',
    ]);
    expect(productOf(after, product(1, '').id)?.version).toBe(2);
    expect(withoutProduct(after, product(2, '').id).products).toHaveLength(1);
    expect(after.items).toEqual(before.items);
    expect(before.products).toEqual([]);
    sameOutside(before, after);
  });
});

// Tests groups, search and filters of the page "Produkte" (U17).
import { describe, expect, it } from 'vitest';
import type { Food, Product } from '../domain/model/schema.ts';
import { groupProducts, productAisles, type ProductFilter } from './product-list.ts';

const year = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const food = (id: string, name: string, aisle: Food['aisle']): Food => ({
  id,
  name,
  synonyms: [],
  aisle,
  season: [],
  available: year,
  diet: 'vegan',
});
const product = (id: string, name: string, foodId?: string): Product => ({
  id,
  name,
  ...(foodId === undefined ? {} : { foodId }),
  eans: [],
  prices: [],
});

const foods = [food('milch', 'Milch', 'kuehlregal'), food('spaghetti', 'Spaghetti', 'trockenware')];
const products = [
  product('p-milch', 'Bio Milch', 'milch'),
  product('p-spaghetti', 'Spaghetti Nr. 5', 'spaghetti'),
  product('p-sonst', 'Ding'),
];
const all: ProductFilter = { query: '', aisle: '', stock: 'all' };
const ids = (groups: ReturnType<typeof groupProducts>): string[] =>
  groups.flatMap((group) => group.products.map((p) => p.id));

describe('groupProducts', () => {
  it('groups by the aisle of the food, products without food under sonstiges', () => {
    const groups = groupProducts(products, foods, all, new Set());
    expect(groups.map((g) => g.aisle)).toEqual(['kuehlregal', 'trockenware', 'sonstiges']);
  });

  it('searches the name without regard to case', () => {
    expect(ids(groupProducts(products, foods, { ...all, query: 'SPAG' }, new Set()))).toEqual([
      'p-spaghetti',
    ]);
  });

  it('filters by aisle', () => {
    expect(ids(groupProducts(products, foods, { ...all, aisle: 'kuehlregal' }, new Set()))).toEqual(
      ['p-milch'],
    );
  });

  it('filters by stock', () => {
    const stocked = new Set(['p-milch']);
    expect(ids(groupProducts(products, foods, { ...all, stock: 'in' }, stocked))).toEqual([
      'p-milch',
    ]);
    expect(ids(groupProducts(products, foods, { ...all, stock: 'out' }, stocked))).toEqual([
      'p-spaghetti',
      'p-sonst',
    ]);
  });
});

describe('productAisles', () => {
  it('lists the aisles that occur in the order of AISLES', () => {
    expect(productAisles(products, foods)).toEqual(['kuehlregal', 'trockenware', 'sonstiges']);
  });
});

// Tests the suggestions while typing on the shopping list with invented foods and products (P22).
import { describe, expect, it } from 'vitest';
import type { Food, Product, ShoppingLine } from '../model/schema.ts';
import { mappedFood, suggestForShopping, type FrequentItem } from './suggest.ts';

const food = (id: string, name: string, synonyms: string[] = []): Food => ({
  id,
  name,
  synonyms,
  aisle: 'obst',
  season: [],
  available: [1],
  diet: 'vegan',
});

const foods: Food[] = [
  food('tomate', 'Tomate', ['Tomaten', 'Paradeiser']),
  food('apfel', 'Apfel', ['Äpfel']),
  food('apfelsaft', 'Apfelsaft'),
  food('zwiebel', 'Zwiebel'),
];

const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const product = (n: number, name: string, foodId?: string): Product => ({
  id: uuid(n),
  name,
  ...(foodId === undefined ? {} : { foodId }),
  eans: [],
  prices: [],
});

const line = (name: string, foodId?: string): ShoppingLine => ({
  key: foodId === undefined ? `name|${name.toLowerCase()}|-` : `${foodId}|-`,
  name,
  ...(foodId === undefined ? {} : { foodId }),
  aisle: 'obst',
  inPantry: false,
  manual: true,
  recipeIds: [],
});

const none = { foods, products: [], lines: [], frequent: [] };

describe('suggestForShopping', () => {
  it('finds a food by its spelling', () => {
    const [first] = suggestForShopping('parad', none);
    expect(first).toMatchObject({ kind: 'food', foodId: 'tomate', name: 'Tomate' });
  });

  it('shows a food already on the list only as its line, first', () => {
    const result = suggestForShopping('tom', { ...none, lines: [line('Tomaten', 'tomate')] });
    expect(result[0]).toMatchObject({ kind: 'line', name: 'Tomaten', lineKey: 'tomate|-' });
    expect(result.some((s) => s.kind === 'food' && s.foodId === 'tomate')).toBe(false);
  });

  it('puts products before foods', () => {
    const result = suggestForShopping('tom', {
      ...none,
      products: [product(1, 'Passierte Tomaten, 500 g', 'tomate')],
    });
    expect(result.map((s) => s.kind)).toEqual(['product', 'food']);
    expect(result[0]).toMatchObject({ productId: uuid(1), foodId: 'tomate' });
  });

  it('ranks the more often bought first at equal quality', () => {
    const frequent: FrequentItem[] = [
      { key: 'food:apfelsaft', name: 'Apfelsaft', count: 7 },
      { key: 'food:apfel', name: 'Apfel', count: 2 },
    ];
    const result = suggestForShopping('apf', { ...none, frequent });
    expect(result.map((s) => [s.name, s.count])).toEqual([
      ['Apfelsaft', 7],
      ['Apfel', 2],
    ]);
  });

  it('ranks an equal name before a word start', () => {
    expect(suggestForShopping('apfel', none).map((s) => s.foodId)).toEqual(['apfel', 'apfelsaft']);
  });

  it('treats umlauts like their base letter', () => {
    expect(suggestForShopping('äpfel', none)[0]).toMatchObject({ foodId: 'apfel' });
    expect(suggestForShopping('ÄPF', none).map((s) => s.foodId)).toContain('apfel');
  });

  it('finds text anywhere, after word starts', () => {
    const result = suggestForShopping('saft', {
      ...none,
      products: [product(1, 'Saft Orange'), product(2, 'Orangensaft')],
    });
    expect(result.map((s) => s.name)).toEqual(['Saft Orange', 'Orangensaft', 'Apfelsaft']);
  });

  it('gives at most the limit', () => {
    const products = Array.from({ length: 12 }, (_, i) => product(i + 1, `Tomate ${String(i)}`));
    expect(suggestForShopping('tom', { ...none, products })).toHaveLength(8);
    expect(suggestForShopping('tom', { ...none, products }, 3)).toHaveLength(3);
  });

  it('gives the five most bought without a term, without those on the list', () => {
    const frequent: FrequentItem[] = [
      { key: 'food:tomate', name: 'Tomaten', count: 9 },
      { key: `product:${uuid(1)}`, name: 'Milch 1 l', count: 8 },
      { key: 'name:klopapier', name: 'Klopapier', count: 7 },
      { key: 'food:apfel', name: 'Apfel', count: 6 },
      { key: 'food:zwiebel', name: 'Zwiebel', count: 5 },
      { key: 'food:apfelsaft', name: 'Apfelsaft', count: 4 },
      { key: 'food:gibtsnicht', name: 'Alt', count: 3 },
    ];
    const sources = {
      ...none,
      products: [product(1, 'Frische Milch', 'milch')],
      lines: [line('Tomaten', 'tomate')],
      frequent,
    };
    for (const text of ['a', '', ' ']) {
      expect(suggestForShopping(text, sources).map((s) => [s.kind, s.name])).toEqual([
        ['product', 'Frische Milch'],
        ['food', 'Klopapier'],
        ['food', 'Apfel'],
        ['food', 'Zwiebel'],
        ['food', 'Apfelsaft'],
      ]);
    }
  });

  it('gives the same output for the same input', () => {
    const sources = { ...none, products: [product(2, 'Apfelmus'), product(1, 'Apfelmus')] };
    expect(suggestForShopping('apf', sources)).toEqual(suggestForShopping('apf', sources));
    expect(
      suggestForShopping('apf', sources)
        .slice(0, 2)
        .map((s) => s.productId),
    ).toEqual([uuid(1), uuid(2)]);
  });
});

describe('mappedFood', () => {
  it('uses the matching rule of the server', () => {
    expect(mappedFood('Paradeiser', foods)?.id).toBe('tomate');
    expect(mappedFood('rote Zwiebeln', foods)?.id).toBe('zwiebel');
    expect(mappedFood('Klopapier', foods)).toBeUndefined();
  });
});

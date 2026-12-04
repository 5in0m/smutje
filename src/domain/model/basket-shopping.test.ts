// Tests matching a basket to the shopping list with fixed data: by product, by food, only planned lines, each line once (ADR-028).
import { describe, expect, it } from 'vitest';
import type { BasketLine } from './basket.ts';
import { matchBasketToList } from './basket-shopping.ts';
import type { Product, ShoppingEvent, ShoppingLine, ShoppingList } from './schema.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-11-23T09:00:00.000Z';
const P = id(50);
const Q = id(51);

const spaghetti: ShoppingLine = {
  key: 'spaghetti|mass',
  name: 'Spaghetti',
  foodId: 'spaghetti',
  productId: P,
  aisle: 'trockenware',
  inPantry: false,
  manual: false,
  recipeIds: [],
};
const onion: ShoppingLine = {
  key: 'zwiebel|count',
  name: 'Zwiebel',
  foodId: 'zwiebel',
  aisle: 'gemuese',
  inPantry: false,
  manual: false,
  recipeIds: [],
};
const list: ShoppingList = {
  id: id(1),
  createdAt: '2026-11-22T10:00:00.000Z',
  from: '2026-11-23',
  to: '2026-11-29',
  lines: [spaghetti, onion],
};
const products: Product[] = [
  { id: P, name: 'Spaghetti Nr. 5', foodId: 'spaghetti', eans: [], prices: [] },
  { id: Q, name: 'Rote Zwiebeln', foodId: 'zwiebel', eans: [], prices: [] },
];

const line = (n: number, productId: string): BasketLine => ({
  eventId: id(n),
  productId,
  name: 'Zeile',
  at: AT,
});

const match = (lines: BasketLine[], events: ShoppingEvent[] = []) =>
  matchBasketToList({ lines, list, events, productIds: new Map(), products });

describe('matchBasketToList', () => {
  it('hits the line with the same product', () => {
    expect(match([line(10, P)])).toEqual([{ key: spaghetti.key, eventId: id(10) }]);
  });

  it('hits a line without product by the food of another product', () => {
    expect(match([line(11, Q)])).toEqual([{ key: onion.key, eventId: id(11) }]);
  });

  it('does not hit a line that is already bought', () => {
    const bought: ShoppingEvent = {
      id: id(20),
      listId: list.id,
      key: spaghetti.key,
      basedOn: null,
      status: 'bought',
      at: AT,
    };
    expect(match([line(10, P)], [bought])).toEqual([]);
  });

  it('hits each list line only once', () => {
    expect(match([line(10, P), line(12, P)])).toEqual([{ key: spaghetti.key, eventId: id(10) }]);
  });

  it('takes the product of a new product from the booking', () => {
    const fresh: BasketLine = { eventId: id(13), name: '4006381333931', at: AT, foodId: 'zwiebel' };
    const result = matchBasketToList({
      lines: [fresh],
      list,
      events: [],
      productIds: new Map([[id(13), id(60)]]),
      products,
    });
    expect(result).toEqual([{ key: onion.key, eventId: id(13) }]);
  });
});

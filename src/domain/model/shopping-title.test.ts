// Tests the title of a shopping line for Reminders: amount, unit, name; packs with and without fill; product name and price never appear (T8).
import { describe, expect, it } from 'vitest';
import type { ShoppingLine } from './schema.ts';
import { shoppingLineTitle } from './shopping-title.ts';

const base: ShoppingLine = {
  key: 'tomate|mass',
  name: 'Tomaten',
  aisle: 'obst',
  inPantry: false,
  manual: false,
  recipeIds: [],
};

describe('shoppingLineTitle', () => {
  it('writes amount, unit and name', () => {
    expect(shoppingLineTitle({ ...base, amount: 500, unit: 'g' })).toBe('500 g Tomaten');
    expect(shoppingLineTitle({ ...base, amount: 1.5, unit: 'l', name: 'Milch' })).toBe(
      '1,5 l Milch',
    );
  });

  it('writes a count without unit and a name without amount', () => {
    expect(shoppingLineTitle({ ...base, name: 'Zwiebeln', amount: 3 })).toBe('3 Zwiebeln');
    expect(shoppingLineTitle({ ...base, name: 'Salz' })).toBe('Salz');
  });

  it('writes packs with the fill in the large unit, never the product name or price', () => {
    const line: ShoppingLine = {
      ...base,
      name: 'Spaghetti',
      amount: 1000,
      unit: 'g',
      packs: 2,
      pack: { amount: 500, unit: 'g' },
      productName: 'Hausmarke Spaghetti Nr. 5',
      unitPriceCents: 199,
    };
    expect(shoppingLineTitle(line)).toBe('2 × Spaghetti 500 g');
    expect(shoppingLineTitle({ ...line, pack: { amount: 1500, unit: 'ml' } })).toBe(
      '2 × Spaghetti 1,5 l',
    );
  });

  it('writes packs without fill as count and name', () => {
    expect(shoppingLineTitle({ ...base, name: 'Eier', packs: 3 })).toBe('3 × Eier');
  });
});

describe('shoppingLineTitle with the name of a piece (K11)', () => {
  it('writes the piece instead of Stück', () => {
    expect(
      shoppingLineTitle(
        { ...base, name: 'Knoblauch', amount: 1, unit: 'stueck' },
        { one: 'Knolle', many: 'Knollen' },
      ),
    ).toBe('1 Knolle Knoblauch');
  });
});

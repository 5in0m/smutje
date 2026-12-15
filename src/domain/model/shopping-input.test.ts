// Tests splitting „Was fehlt?“ into name and amount (E16) and reading the amount field of a line (E17).
import { describe, expect, it } from 'vitest';
import { parseAmountField, splitShoppingText, type ShoppingInput } from './shopping-input.ts';

const CASES: readonly (readonly [string, ShoppingInput])[] = [
  ['', { name: '' }],
  ['Eier', { name: 'Eier' }],
  ['500 g Mehl', { name: 'Mehl', amount: 500, unit: 'g' }],
  ['Mehl 500g', { name: 'Mehl', amount: 500, unit: 'g' }],
  ['Milch 1,5 l', { name: 'Milch', amount: 1.5, unit: 'l' }],
  ['2 Eier', { name: 'Eier', amount: 2 }],
  ['1 ½ l Milch', { name: 'Milch', amount: 1.5, unit: 'l' }],
  ['2–3 Zwiebeln', { name: 'Zwiebeln', amount: 3 }],
  ['Tomaten, passiert', { name: 'Tomaten, passiert' }],
  ['1 Dose Tomaten, passiert', { name: 'Tomaten, passiert', amount: 1, unit: 'dose' }],
  ['500 g', { name: '500 g' }],
  ['Pizza 4 Käse', { name: 'Pizza 4 Käse' }],
  ['Eier 6', { name: 'Eier', amount: 6 }],
  // Known limit: a number in front of a name always counts as the amount.
  ['7 Up', { name: 'Up', amount: 7 }],
  ['Mehl 1.000 g', { name: 'Mehl', amount: 1000, unit: 'g' }],
  ['1.000 g Mehl', { name: 'Mehl', amount: 1000, unit: 'g' }],
];

describe('splitShoppingText', () => {
  it.each(CASES)('%j', (text, expected) => {
    expect(splitShoppingText(text)).toEqual(expected);
  });
});

describe('parseAmountField (E17)', () => {
  it.each([
    ['', { amount: null, unit: null }],
    ['500 g', { amount: 500, unit: 'g' }],
    ['2', { amount: 2, unit: null }],
    ['1,5 l', { amount: 1.5, unit: 'l' }],
    ['1.000 g', { amount: 1000, unit: 'g' }],
    ['Mehl', undefined],
    ['500 g Mehl', undefined],
  ] as const)('%j', (value, expected) => {
    expect(parseAmountField(value)).toEqual(expected);
  });
});

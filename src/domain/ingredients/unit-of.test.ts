// Tests the unit words in a name and the unit an amount counts in (P57, step K11, ADR-073).
import { describe, expect, it } from 'vitest';
import { stockUnitOf, unitOf, wordUnit } from './unit-of.ts';

describe('wordUnit', () => {
  it.each([
    ['Knoblauchzehen', 'zehe'],
    ['Knoblauchzehe', 'zehe'],
    ['Knolle Knoblauch', 'stueck'],
    ['Fenchelknolle', 'stueck'],
    ['Salatkopf', 'stueck'],
    ['Vanilleschote', 'stueck'],
    ['frische Thymianzweige', 'zweig'],
    ['Petersilienstiele', 'zweig'],
    ['Lorbeerblätter', 'blatt'],
    ['Selleriestangen', 'stange'],
    ['Zitronenscheiben', 'scheibe'],
    ['Zehe', 'zehe'],
  ] as const)('%s gives %s', (name, unit) => {
    expect(wordUnit(name)).toBe(unit);
  });

  it.each([
    'Knollensellerie',
    'Kopfsalat',
    'Scheibenkäse',
    'Blattspinat',
    'Knoblauch',
    'Ananasstücke',
  ])('%s gives no unit', (name) => {
    expect(wordUnit(name)).toBeUndefined();
  });
});

describe('unitOf', () => {
  it('takes the own unit', () => {
    expect(unitOf({ amount: 3, unit: 'g', name: 'Knoblauch', foodId: 'knoblauch' }, {})).toBe('g');
  });

  it('keeps an ingredient without a food as stored', () => {
    expect(unitOf({ amount: 3, name: 'Knoblauch' }, {})).toBeUndefined();
  });

  it('has no unit without an amount', () => {
    expect(unitOf({ name: 'Knoblauch', foodId: 'knoblauch' }, {})).toBeUndefined();
  });

  it('takes the bare unit of the food', () => {
    expect(unitOf({ amount: 3, name: 'Knoblauch', foodId: 'knoblauch' }, { bare: 'zehe' })).toBe(
      'zehe',
    );
  });

  it('counts pieces without a bare unit', () => {
    expect(unitOf({ amount: 2, name: 'Zwiebeln', foodId: 'zwiebel' }, {})).toBe('stueck');
  });

  it('lets a word of the name win over bare', () => {
    expect(
      unitOf({ amount: 1, name: 'Knolle Knoblauch', foodId: 'knoblauch' }, { bare: 'zehe' }),
    ).toBe('stueck');
  });

  it('applies the same rule to a pantry item', () => {
    expect(
      stockUnitOf({ amount: 1, name: 'Knoblauch', foodId: 'knoblauch' }, { bare: 'zehe' }),
    ).toBe('zehe');
  });
});

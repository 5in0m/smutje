// Tests reading of yield texts and the conversion to one person (ADR-010).
import { describe, expect, it } from 'vitest';
import type { Ingredient } from '../model/schema.ts';
import { parseYield, toPerPerson } from './yield.ts';

const missing = [{ path: 'basis', code: 'basis', text: 'Personenzahl fehlt, 4 angenommen' }];

describe('parseYield', () => {
  it.each([
    ['4 Portionen', 4],
    ['für 2 Personen', 2],
    ['12', 12],
  ])('%s is for %i persons', (text, servings) => {
    expect(parseYield(text)).toEqual({
      basis: { kind: 'person' },
      sourceServings: servings,
      notes: [],
    });
  });

  it.each(['4-6 Personen', '4–6 Personen', '4 bis 6 Personen'])(
    '%s takes the first number',
    (text) => {
      expect(parseYield(text)).toEqual({
        basis: { kind: 'person' },
        sourceServings: 4,
        notes: [{ path: 'basis', code: 'basis', text: 'Spanne 4–6, 4 angenommen' }],
      });
    },
  );

  it.each([
    ['1 Springform (26 cm)', 1, 'Springform (26 cm)'],
    ['ca. 30 Stück', 30, 'Stück'],
    ['Für 1 Kastenform', 1, 'Kastenform'],
    ['24 Kekse', 24, 'Kekse'],
    ['ein Blech', 1, 'Blech'],
    ['Springform (26 cm)', 1, 'Springform (26 cm)'],
    ['1,5 Laib.', 1.5, 'Laib'],
  ])('%s is a fixed amount', (text, amount, unit) => {
    expect(parseYield(text)).toEqual({ basis: { kind: 'fixed', amount, unit }, notes: [] });
  });

  it.each(['', undefined, 'viele', '0 Portionen', '500 Portionen'])(
    '%s falls back to 4',
    (text) => {
      expect(parseYield(text)).toEqual({
        basis: { kind: 'person' },
        sourceServings: 4,
        notes: missing,
      });
    },
  );

  it('does not match fixed words inside other words', () => {
    expect(parseYield('4 Portionen Brotaufstrich').basis.kind).toBe('person');
  });
});

describe('toPerPerson', () => {
  const flour: Ingredient[] = [{ amount: 250, amountMax: 500, unit: 'g', name: 'Mehl' }];

  it('divides by the servings of the source', () => {
    expect(toPerPerson(flour, parseYield('4 Portionen'))).toEqual([
      { amount: 62.5, amountMax: 125, unit: 'g', name: 'Mehl' },
    ]);
  });

  it('keeps a fixed basis as it is', () => {
    expect(toPerPerson(flour, parseYield('1 Springform'))).toEqual(flour);
  });
});

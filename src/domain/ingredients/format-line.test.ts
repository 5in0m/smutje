// Tests writing of ingredient lines and the round trip with the parser (ADR-010).
import { describe, expect, it } from 'vitest';
import { formatAmount, formatIngredientLine, formatIngredientLines } from './format-line.ts';
import { parseIngredientLine, parseIngredientLines } from './parse-line.ts';

describe('formatAmount', () => {
  it.each([
    [1.5, '1,5'],
    [0.25, '0,25'],
    [1 / 3, '0,33'],
    [200, '200'],
    [62.5, '62,5'],
    [2.001, '2'],
  ])('%f is written %s', (value, expected) => {
    expect(formatAmount(value)).toBe(expected);
  });
});

describe('formatIngredientLine', () => {
  it('writes amount, range, unit, name and note', () => {
    expect(
      formatIngredientLine({ amount: 2, amountMax: 3, unit: 'el', name: 'Öl', note: 'kalt' }),
    ).toBe('2–3 EL Öl, kalt');
  });

  it('writes the unit Flasche', () => {
    expect(formatIngredientLine({ amount: 2, unit: 'flasche', name: 'Bier' })).toBe(
      '2 Flasche Bier',
    );
  });

  it('writes only the name without an amount', () => {
    expect(formatIngredientLine({ name: 'Salz', note: 'fein' })).toBe('Salz, fein');
  });
});

describe('round trip', () => {
  it.each([
    '200 g Mehl',
    '1,5 kg Kartoffeln, festkochend',
    '1/2 TL Salz',
    '2-3 Zwiebeln',
    '3 Eier (Größe M)',
    '1 Dose Tomaten (400 g)',
    '2 Pck. Vanillezucker',
    'Salz und Pfeffer',
  ])('%s reads back the same', (line) => {
    const ingredient = parseIngredientLine(line);
    expect(ingredient).toBeDefined();
    if (ingredient === undefined) return;
    expect(parseIngredientLine(formatIngredientLine(ingredient))).toEqual(ingredient);
  });

  it('keeps groups, including a return to no group', () => {
    const ingredients = parseIngredientLines(
      'Salz\n\nTeig:\n200 g Mehl\n1 Ei\n\nBelag:\n2 Äpfel\n#\nZimt',
    );
    expect(formatIngredientLines(ingredients)).toBe(
      'Salz\n\nTeig:\n200 g Mehl\n1 Ei\n\nBelag:\n2 Äpfel\n\n#\nZimt',
    );
    expect(parseIngredientLines(formatIngredientLines(ingredients))).toEqual(ingredients);
  });
});

// Tests the output line of the coverage script: numbers only, no ingredient names (P24, ADR-010).
import { describe, expect, it } from 'vitest';
import type { Food } from '../src/domain/model/schema.ts';
import { coverageLine } from './food-coverage.ts';

const mehl: Food = {
  id: 'mehl',
  name: 'Mehl',
  synonyms: [],
  aisle: 'backzutaten',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
};
const exchange = (names: string[]): string =>
  JSON.stringify({
    format: 'smutje.recipes',
    version: 1,
    recipes: [
      {
        title: 'Erfundenes Gericht',
        basis: { kind: 'person' },
        ingredients: names.map((name) => ({ name })),
        steps: [],
        tags: [],
        source: { kind: 'editor' },
        reviewNotes: [],
      },
    ],
  });

describe('coverageLine', () => {
  it('prints one line with numbers and a decimal comma', () => {
    const line = coverageLine(exchange(['Mehl', 'Mehl', 'Drachenfrucht']), [mehl]);
    expect(line).toBe('Rezepte 1 · Zutaten 3 · erkannt 2 (66,7 %)');
  });

  it('never prints a name from the file', () => {
    const line = coverageLine(exchange(['Drachenfrucht']), [mehl]) ?? '';
    expect(line).not.toMatch(/Drachenfrucht|Erfundenes/);
  });

  it('refuses invalid text', () => {
    expect(coverageLine('{kaputt', [mehl])).toBeUndefined();
  });
});

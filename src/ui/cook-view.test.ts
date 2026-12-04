// Tests what the cook mode shows, with made-up ingredients (P23).
import { describe, expect, it } from 'vitest';
import type { Ingredient } from '../domain/model/schema.ts';
import {
  clockTime,
  forPersonsText,
  indexedGroups,
  missingText,
  uncheckedNames,
} from './cook-view.ts';

const ingredients: Ingredient[] = [
  { name: 'Butter', amount: 100, unit: 'g', group: 'Teig' },
  { name: 'Mehl', amount: 200, unit: 'g', group: 'Teig' },
  { name: 'Salz' },
  { name: 'Zucker', amount: 1, unit: 'el', group: 'Teig' },
];

describe('indexedGroups', () => {
  it('keeps consecutive groups together and each index', () => {
    const groups = indexedGroups(ingredients);
    expect(groups.map((g) => g.name)).toEqual(['Teig', undefined, 'Teig']);
    expect(groups.map((g) => g.items.map((item) => item.index))).toEqual([[0, 1], [2], [3]]);
  });
});

describe('missingText', () => {
  it('says what is short, not in the pantry, or unknown', () => {
    expect(missingText({ name: 'Butter', reason: 'short', short: { amount: 50, unit: 'g' } })).toBe(
      'Butter: 50 g fehlen',
    );
    expect(
      missingText({ name: 'Spaghetti', reason: 'none', short: { amount: 200, unit: 'g' } }),
    ).toBe('Spaghetti: nicht im Vorrat (200 g)');
    expect(missingText({ name: 'Glück', reason: 'no-food' })).toBe(
      'Glück: ohne Lebensmittel, Vorrat unbekannt',
    );
  });
});

describe('uncheckedNames', () => {
  it('names the unticked in recipe order', () => {
    expect(uncheckedNames(ingredients, [0, 3])).toEqual(['Mehl', 'Salz']);
    expect(uncheckedNames(ingredients, [0, 1, 2, 3])).toEqual([]);
  });
});

describe('forPersonsText and clockTime', () => {
  it('uses the singular for one person', () => {
    expect(forPersonsText(1)).toBe('für 1 Person');
    expect(forPersonsText(4)).toBe('für 4 Personen');
  });

  it('writes the local time with two digits', () => {
    expect(clockTime(new Date(2026, 10, 24, 7, 5))).toBe('07:05');
    expect(clockTime(new Date(2026, 10, 24, 19, 30))).toBe('19:30');
  });
});

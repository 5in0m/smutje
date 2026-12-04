// Tests the ingredient search of the recipe list: folding, terms, distance, fuzzy words (U7).
import { describe, expect, it } from 'vitest';
import { fold, fuzzyWordMatch, osaDistance, recipeMatches, searchTerms } from './recipe-search.ts';
import type { Food, Recipe } from './schema.ts';

describe('fold', () => {
  it.each([
    ['Möhre', 'mohre'],
    ['Straße', 'strasse'],
    ['  Rote   Linsen ', 'rote linsen'],
  ])('%s → %s', (text, expected) => {
    expect(fold(text)).toBe(expected);
  });
});

describe('searchTerms', () => {
  it('splits at commas and drops empty terms', () => {
    expect(searchTerms(' Lauch , ,Kartoffel ')).toEqual(['lauch', 'kartoffel']);
  });

  it('keeps the first 8 of 9 terms', () => {
    const terms = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
    expect(searchTerms(terms.join(','))).toEqual(terms.slice(0, 8));
  });
});

describe('osaDistance', () => {
  it.each([
    ['kartofel', 'kartoffel', 1],
    ['ab', 'ba', 1],
    ['', 'abc', 3],
  ])('%s ↔ %s is %i', (a, b, expected) => {
    expect(osaDistance(a, b)).toBe(expected);
  });
});

describe('fuzzyWordMatch', () => {
  it.each([
    ['kartofel', 'kartoffeln', true],
    ['zuchini', 'zucchini', true],
    ['reis', 'mais', false],
    ['ei', 'el', false],
  ])('%s ~ %s is %s', (term, word, expected) => {
    expect(fuzzyWordMatch(term, word)).toBe(expected);
  });
});

describe('recipeMatches', () => {
  const lauch: Food = {
    id: 'lauch',
    name: 'Lauch',
    synonyms: ['porree'],
    aisle: 'gemuese',
    season: [],
    available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    diet: 'vegan',
  };
  const foods = new Map([[lauch.id, lauch]]);
  const eintopf: Recipe = {
    id: '00000000-0000-4000-8000-000000000001',
    title: 'Eintopf',
    basis: { kind: 'person' },
    ingredients: [
      { amount: 1, unit: 'stueck', name: 'Porree', foodId: 'lauch' },
      { amount: 200, unit: 'g', name: 'Kartoffeln' },
    ],
    steps: ['Kochen.'],
    tags: [],
    source: { kind: 'editor' },
    reviewNotes: [],
    status: 'approved',
  };

  it('needs every term', () => {
    expect(recipeMatches(eintopf, foods, ['lauch', 'kartoffel'], false)).toBe(true);
    expect(recipeMatches(eintopf, foods, ['lauch', 'reis'], false)).toBe(false);
  });

  it('finds a typo only when fuzzy', () => {
    expect(recipeMatches(eintopf, foods, ['kartofel'], false)).toBe(false);
    expect(recipeMatches(eintopf, foods, ['kartofel'], true)).toBe(true);
  });
});

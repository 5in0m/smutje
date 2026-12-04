// Tests matching of free ingredient text to catalog foods (ADR-009).
import { describe, expect, it } from 'vitest';
import type { Food } from '../model/schema.ts';
import { foodCatalog } from './catalog.de.ts';
import { buildFoodIndex, matchFood, matchFoodWithSource } from './match.ts';

const index = buildFoodIndex(foodCatalog);

describe('matchFood', () => {
  it.each([
    ['Zwiebeln', 'zwiebel'],
    ['rote Zwiebeln', 'rote-zwiebel'],
    ['Gemüsezwiebel', 'zwiebel'],
    ['Frühlingszwiebeln', 'fruehlingszwiebel'],
    ['Knoblauchzehen', 'knoblauch'],
    ['Eier', 'ei'],
    ['Äpfel', 'apfel'],
    ['Mehl (Type 405)', 'mehl'],
    ['Olivenöl, nativ extra', 'olivenoel'],
    ['Kirschtomaten', 'cherrytomate'],
    ['Romatomaten', 'tomate'],
    ['Spaghetti', 'spaghetti'],
    ['frische Petersilie', 'petersilie'],
    ['Ananas', 'ananas'],
    ['Möhren', 'moehre'],
  ])('%j → %s', (text, id) => {
    expect(matchFood(text, index)).toBe(id);
  });

  it.each(['Xylophon', '', '123'])('%j → undefined', (text) => {
    expect(matchFood(text, index)).toBeUndefined();
  });

  it('matches every catalog name and synonym to its own food', () => {
    for (const food of foodCatalog) {
      for (const text of [food.name, ...food.synonyms])
        expect(matchFood(text, index), text).toBe(food.id);
    }
  });
});

const food = (id: string, synonyms: string[], learned?: string[]): Food => ({
  id,
  name: id,
  synonyms,
  aisle: 'sonstiges',
  season: [],
  available: [1],
  diet: 'vegan',
  ...(learned === undefined ? {} : { learned }),
});

describe('buildFoodIndex', () => {
  it('throws on a key shared by two foods', () => {
    expect(() => buildFoodIndex([food('a', ['gemeinsam']), food('b', ['Gemeinsam'])])).toThrow(
      'gemeinsam',
    );
  });
});

describe('matchFoodWithSource', () => {
  const learnedIndex = buildFoodIndex(
    foodCatalog.map((f) => (f.id === 'schmand' ? { ...f, learned: ['sahne'] } : f)),
  );

  it('prefers a learned spelling over the rule', () => {
    expect(matchFood('Sahne', index)).toBe('sahne');
    expect(matchFoodWithSource('Sahne', learnedIndex)).toEqual({
      foodId: 'schmand',
      via: 'learned',
    });
  });

  it('uses a learned spelling only for the whole text', () => {
    expect(matchFoodWithSource('saure Sahne', learnedIndex)).toEqual({
      foodId: matchFood('saure Sahne', index),
      via: 'rule',
    });
  });

  it('gives a learned text of two foods to the smaller id, without error', () => {
    const shared = buildFoodIndex([food('b', [], ['gemeinsam']), food('a', [], ['gemeinsam'])]);
    expect(matchFoodWithSource('Gemeinsam', shared)).toEqual({ foodId: 'a', via: 'learned' });
  });

  it('matches nothing for an ignored text, even when a food has that name', () => {
    const water = buildFoodIndex([food('wasser', ['wasser'], [])]);
    expect(matchFoodWithSource('Wasser', water)).toEqual({ foodId: 'wasser', via: 'rule' });
    expect(matchFoodWithSource(' Wasser ', water, new Set(['wasser']))).toBeUndefined();
    expect(matchFoodWithSource('Zwiebel', index, new Set(['wasser']))?.foodId).toBe('zwiebel');
  });

  it('returns undefined when nothing matches', () => {
    expect(matchFoodWithSource('Xylophon', learnedIndex)).toBeUndefined();
  });
});

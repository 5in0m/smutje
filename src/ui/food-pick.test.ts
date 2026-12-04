// Tests for the hits while typing a food name (F13).
import { describe, expect, it } from 'vitest';
import { foodPicks } from './food-pick.ts';

const foods = [
  { id: 'butter', name: 'Butter' },
  { id: 'buttermilch', name: 'Buttermilch' },
  { id: 'erdnussbutter', name: 'Erdnussbutter' },
  { id: 'kraeuterbutter', name: 'Kräuterbutter' },
  { id: 'mehl', name: 'Mehl' },
  { id: 'weizenmehl', name: 'Weizenmehl Type 405' },
];
const ids = (text: string, limit?: number): string[] =>
  foodPicks(text, foods, limit).map((food) => food.id);

describe('foodPicks', () => {
  it('ranks exact, then word start, then contained, each by name', () => {
    expect(ids('butter')).toEqual(['butter', 'buttermilch', 'erdnussbutter', 'kraeuterbutter']);
  });
  it('finds a word start and a contained part', () => {
    expect(ids('Mehl')).toEqual(['mehl', 'weizenmehl']);
    expect(ids('405')).toEqual(['weizenmehl']);
  });
  it('gives nothing for no hit or empty text', () => {
    expect(ids('xyz')).toEqual([]);
    expect(ids('')).toEqual([]);
    expect(ids('  ')).toEqual([]);
  });
  it('keeps to the limit', () => {
    expect(ids('butter', 2)).toHaveLength(2);
  });
});

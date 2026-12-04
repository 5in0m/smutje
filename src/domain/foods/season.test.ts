// Tests seasonality and availability lookups with fixed dates (ADR-009, ADR-022).
import { describe, expect, it } from 'vitest';
import type { Food } from '../model/schema.ts';
import { foodCatalog } from './catalog.de.ts';
import { inSeason, isAvailable, monthOf, seasonalFoods, seasonalIngredients } from './season.ts';

const food = (id: string) => {
  const found = foodCatalog.find((f) => f.id === id);
  if (found === undefined) throw new Error(`missing ${id}`);
  return found;
};

describe('monthOf', () => {
  it('reads the month from an ISO date', () => {
    expect(monthOf('2026-11-19')).toBe(11);
    expect(monthOf('2026-01-02')).toBe(1);
  });
});

describe('inSeason', () => {
  it.each([
    ['spargel', '2026-05-10', true],
    ['spargel', '2026-11-19', false],
    ['gruenkohl', '2026-11-19', true],
    ['gruenkohl', '2026-07-01', false],
    ['erdbeere', '2026-06-30', true],
    ['kuerbis', '2026-08-01', true],
    ['mehl', '2026-08-01', false],
    ['mehl', '2026-01-01', false],
  ])('%s am %s → %s', (id, date, expected) => {
    expect(inSeason(food(id), date)).toBe(expected);
  });
});

describe('isAvailable', () => {
  it.each([
    ['spargel', '2026-03-15', false],
    ['spargel', '2026-05-01', true],
    ['spargel', '2026-07-01', false],
    ['apfel', '2026-02-10', true],
    ['zitrone', '2026-11-20', true],
  ])('%s am %s → %s', (id, date, expected) => {
    expect(isAvailable(food(id), date)).toBe(expected);
  });

  it('keeps availability apart from the season', () => {
    expect(inSeason(food('apfel'), '2026-02-10')).toBe(false);
  });
});

describe('seasonalFoods', () => {
  it('lists seasonal foods sorted by name', () => {
    const list = seasonalFoods(foodCatalog, '2026-11-19');
    const ids = list.map((f) => f.id);
    expect(ids).toContain('gruenkohl');
    expect(ids).toContain('lauch');
    expect(ids).not.toContain('spargel');
    const names = list.map((f) => f.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'de')));
  });
});

describe('seasonalIngredients', () => {
  const made = (id: string, name: string, season: number[]): Food => ({
    ...food('mehl'),
    id,
    name,
    synonyms: [],
    season,
    available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  });
  const a = made('a', 'Bärlauch', [4, 5, 6]);
  const b = made('b', 'Bohne', []);
  const c = made('c', 'Aal', [5]);
  const recipe = {
    ingredients: [
      { name: 'A', foodId: 'a' },
      { name: 'B', foodId: 'b' },
      { name: 'C', foodId: 'c' },
      { name: 'A noch mal', foodId: 'a' },
      { name: 'Salz' },
    ],
  };

  it('lists each seasonal food once, sorted by name', () => {
    expect(seasonalIngredients(recipe, [a, b, c], '2026-05-10')).toEqual([c, a]);
    expect(seasonalIngredients(recipe, [a, b, c], '2026-11-21')).toEqual([]);
  });

  it('ignores a foodId that is not in the list', () => {
    const unknown = { ingredients: [{ name: 'X', foodId: 'gibt-es-nicht' }] };
    expect(seasonalIngredients(unknown, [a, b, c], '2026-05-10')).toEqual([]);
  });
});

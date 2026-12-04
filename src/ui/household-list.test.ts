// Tests groups and search of the page "Haushaltsartikel" (D2).
import { describe, expect, it } from 'vitest';
import type { Food } from '../domain/model/schema.ts';
import { groupHousehold, type HouseholdFilter } from './household-list.ts';

const year = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const food = (id: string, name: string, extra: Partial<Food> = {}): Food => ({
  id,
  name,
  synonyms: [],
  aisle: 'haushalt',
  season: [],
  available: year,
  diet: 'vegan',
  household: true,
  ...extra,
});

const foods = [
  food('blumenerde', 'Blumenerde', { aisle: 'garten' }),
  food('toilettenpapier', 'Toilettenpapier', { synonyms: ['klopapier'] }),
  food('zahnpasta', 'Zahnpasta', { aisle: 'drogerie' }),
  food('alufolie', 'Alufolie'),
  { ...food('milch', 'Milch', { aisle: 'kuehlregal' }), household: undefined },
];

const all: HouseholdFilter = { query: '', aisle: '', stock: 'all' };
const ids = (groups: ReturnType<typeof groupHousehold>): string[] =>
  groups.flatMap((group) => group.foods.map((f) => f.id));

describe('groupHousehold', () => {
  it('groups by aisle in the order of AISLES and sorts by name', () => {
    const groups = groupHousehold(foods, all, new Set());
    expect(groups.map((group) => group.aisle)).toEqual(['drogerie', 'haushalt', 'garten']);
    expect(groups[1]?.foods.map((f) => f.id)).toEqual(['alufolie', 'toilettenpapier']);
  });

  it('finds a spelling', () => {
    const groups = groupHousehold(foods, { ...all, query: 'klopapier' }, new Set());
    expect(groups.flatMap((group) => group.foods.map((f) => f.id))).toEqual(['toilettenpapier']);
  });

  it('leaves out foods without the feature, even when they match', () => {
    expect(groupHousehold(foods, { ...all, query: 'milch' }, new Set())).toEqual([]);
  });

  it('shows only the chosen aisle', () => {
    expect(ids(groupHousehold(foods, { ...all, aisle: 'garten' }, new Set()))).toEqual([
      'blumenerde',
    ]);
  });

  it('"in" shows only articles of the pantry, "out" only the others', () => {
    const stocked = new Set(['alufolie', 'zahnpasta']);
    expect(ids(groupHousehold(foods, { ...all, stock: 'in' }, stocked))).toEqual([
      'zahnpasta',
      'alufolie',
    ]);
    expect(ids(groupHousehold(foods, { ...all, stock: 'out' }, stocked))).toEqual([
      'toilettenpapier',
      'blumenerde',
    ]);
  });

  it('combines search, aisle and stock', () => {
    const stocked = new Set(['alufolie']);
    const filter: HouseholdFilter = { query: 'folie', aisle: 'haushalt', stock: 'in' };
    expect(ids(groupHousehold(foods, filter, stocked))).toEqual(['alufolie']);
    expect(ids(groupHousehold(foods, { ...filter, stock: 'out' }, stocked))).toEqual([]);
  });
});

// Tests for allergensOf, avoidance and foodsInGroup (P40, ADR-059).
import { describe, expect, it } from 'vitest';
import type { Food } from '../model/schema.ts';
import { allergensOf, avoidance, foodsInGroup } from './allergens.ts';

const defaults = {
  walnuss: ['schalenfruechte'],
  apfel: ['birke', 'fruktose'],
  milch: ['milch', 'laktose'],
} as const;
const food = (id: string, extra: Partial<Food> = {}): Food => ({
  id,
  name: id,
  synonyms: [],
  aisle: 'obst',
  season: [],
  available: [1],
  diet: 'vegan',
  ...extra,
});

describe('allergensOf', () => {
  it('uses the default when the food has no own value', () => {
    expect(allergensOf(food('walnuss'), defaults)).toEqual(['schalenfruechte']);
  });
  it('lets the own value win over the default, even when empty', () => {
    expect(allergensOf(food('walnuss', { allergens: ['soja'] }), defaults)).toEqual(['soja']);
    expect(allergensOf(food('walnuss', { allergens: [] }), defaults)).toEqual([]);
  });
  it('gives none for an unknown food and for household articles', () => {
    expect(allergensOf(food('unbekannt'), defaults)).toEqual([]);
    expect(allergensOf(food('walnuss', { household: true }), defaults)).toEqual([]);
  });
});

describe('avoidance', () => {
  const walnuss = food('walnuss');
  const apfel = food('apfel');
  it('is undefined without groups', () => {
    expect(avoidance({}, walnuss, defaults)).toBeUndefined();
    expect(avoidance({ avoidGroups: [] }, walnuss, defaults)).toBeUndefined();
  });
  it('is hard for an allergen and soft for a cross-allergy', () => {
    expect(
      avoidance({ avoidGroups: [{ group: 'schalenfruechte', except: [] }] }, walnuss, defaults),
    ).toBe('hard');
    expect(avoidance({ avoidGroups: [{ group: 'birke', except: [] }] }, apfel, defaults)).toBe(
      'soft',
    );
  });
  it('ignores a food listed as exception of that group', () => {
    expect(
      avoidance(
        { avoidGroups: [{ group: 'schalenfruechte', except: ['walnuss'] }] },
        walnuss,
        defaults,
      ),
    ).toBeUndefined();
  });
  it('lets hard win over soft, also when the exception only covers the hard group', () => {
    const both = [
      { group: 'birke' as const, except: [] },
      { group: 'fruktose' as const, except: [] },
    ];
    expect(avoidance({ avoidGroups: both }, apfel, defaults)).toBe('hard');
    const exceptHard = [
      { group: 'birke' as const, except: [] },
      { group: 'fruktose' as const, except: ['apfel'] },
    ];
    expect(avoidance({ avoidGroups: exceptHard }, apfel, defaults)).toBe('soft');
  });
  it('is undefined for a food outside the group', () => {
    expect(
      avoidance({ avoidGroups: [{ group: 'milch', except: [] }] }, walnuss, defaults),
    ).toBeUndefined();
  });
});

describe('foodsInGroup', () => {
  it('lists the foods of a group', () => {
    const foods = [food('walnuss'), food('apfel'), food('milch')];
    expect(foodsInGroup('fruktose', foods, defaults).map((f) => f.id)).toEqual(['apfel']);
  });
});

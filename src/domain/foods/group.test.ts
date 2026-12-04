// Tests foodGroupOf: own choice, catalog exceptions, derivation from aisle and diet (P30, ADR-051).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from './catalog.de.ts';
import { foodGroupOf } from './group.ts';
import { FOOD_GROUPS } from '../model/schema.ts';

function catalog(id: string): (typeof foodCatalog)[number] {
  const food = foodCatalog.find((entry) => entry.id === id);
  if (food === undefined) throw new Error(`not in catalog: ${id}`);
  return food;
}

describe('foodGroupOf', () => {
  it.each([
    ['linsen', 'huelsenfruechte'],
    ['rinderhack', 'fleisch'],
    ['salami', 'wurst'],
    ['lachs', 'fisch'],
    ['raeucherlachs', 'fisch'],
    ['gouda', 'milch'],
    ['hafermilch', 'sonstiges'],
    ['tofu', 'huelsenfruechte'],
    ['kartoffel', 'kartoffeln'],
    ['vollkornbrot', 'vollkorn'],
    ['brot', 'getreide'],
    ['spaghetti', 'getreide'],
    ['olivenoel', 'fette'],
    ['knoblauch', 'wuerzen'],
    ['huehnerbruehe', 'wuerzen'],
    ['anchovis', 'wuerzen'],
    ['toilettenpapier', 'sonstiges'],
  ])('puts %s into %s', (id, group) => {
    expect(foodGroupOf(catalog(id))).toBe(group);
  });

  it('derives an own food from aisle and diet, unless it has its own group', () => {
    const own = { id: 'testbohne', aisle: 'konserven', diet: 'vegan' } as const;
    expect(foodGroupOf(own)).toBe('sonstiges');
    expect(foodGroupOf({ ...own, group: 'huelsenfruechte' })).toBe('huelsenfruechte');
  });

  it('takes the own choice before the default', () => {
    expect(foodGroupOf({ ...catalog('linsen'), group: 'gemuese' })).toBe('gemuese');
  });

  it('puts household articles into sonstiges', () => {
    expect(
      foodGroupOf({ id: 'linsen', aisle: 'trockenware', diet: 'vegan', household: true }),
    ).toBe('sonstiges');
  });

  it('derives the cooled and frozen aisles from the diet', () => {
    const cooled = { id: 'x', aisle: 'kuehlregal' } as const;
    expect(foodGroupOf({ ...cooled, diet: 'meat' })).toBe('wurst');
    expect(foodGroupOf({ ...cooled, diet: 'fish' })).toBe('fisch');
    expect(foodGroupOf({ ...cooled, diet: 'vegetarian' })).toBe('milch');
    expect(foodGroupOf({ ...cooled, diet: 'vegan' })).toBe('sonstiges');
    expect(foodGroupOf({ id: 'x', aisle: 'tiefkuehl', diet: 'meat' })).toBe('fleisch');
    expect(foodGroupOf({ id: 'x', aisle: 'international', diet: 'fish' })).toBe('fisch');
    expect(foodGroupOf({ id: 'x', aisle: 'tiefkuehl', diet: 'vegetarian' })).toBe('sonstiges');
  });

  it('gives every catalog food a group', () => {
    for (const food of foodCatalog) expect(FOOD_GROUPS).toContain(foodGroupOf(food));
  });
});

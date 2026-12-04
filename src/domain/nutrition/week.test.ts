// Tests for the nutrients of the planned week per person and day (M14, ADR-061).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../foods/catalog.de.ts';
import type { Food, Person, Recipe } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import { weekNutrition } from './week.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const foods = new Map<string, Food>(foodCatalog.map((food) => [food.id, food]));
const POTATOES: Recipe = {
  id: id(1),
  status: 'approved',
  title: 'Kartoffeln',
  basis: { kind: 'person' },
  ingredients: [{ foodId: 'kartoffel', name: 'Kartoffeln', amount: 200, unit: 'g' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};
const recipes = new Map([[POTATOES.id, POTATOES]]);
const run = (
  entries: { date: string; recipeId?: string; persons: number }[],
  people: Person[] = [],
) =>
  weekNutrition({ entries, recipes, foods, settings: defaultSettings, date: '2026-12-02', people });
const woman: Person = {
  id: id(9),
  name: 'Anna',
  diet: 'all',
  dislikes: [],
  intolerances: [],
  favorites: [],
  sex: 'f',
  activity: 'mid',
};

describe('weekNutrition', () => {
  it('averages two days with one dish each, per person', () => {
    const one = run([{ date: '2026-11-30', recipeId: POTATOES.id, persons: 1 }]);
    const two = run([
      { date: '2026-11-30', recipeId: POTATOES.id, persons: 1 },
      { date: '2026-12-01', recipeId: POTATOES.id, persons: 2 },
    ]);
    expect(one?.perPersonDay.kcal).toBeCloseTo(166);
    expect(two?.days).toBe(2);
    expect(two?.perPersonDay.kcal).toBeCloseTo(166);
  });

  it('adds the dishes of one day and divides by the days with a dish', () => {
    const result = run([
      { date: '2026-11-30', recipeId: POTATOES.id, persons: 1 },
      { date: '2026-11-30', recipeId: POTATOES.id, persons: 1 },
      { date: '2026-12-01', recipeId: POTATOES.id, persons: 1 },
    ]);
    expect(result?.days).toBe(2);
    expect(result?.perPersonDay.kcal).toBeCloseTo(249);
  });

  it('does not count an entry without recipe, another week or an unknown recipe', () => {
    expect(
      run([
        { date: '2026-11-30', persons: 2 },
        { date: '2026-12-20', recipeId: POTATOES.id, persons: 2 },
        { date: '2026-12-01', recipeId: id(77), persons: 2 },
      ]),
    ).toBeUndefined();
  });

  it('reads the reference of the people, the default one without people', () => {
    const entries = [{ date: '2026-11-30', recipeId: POTATOES.id, persons: 1 }];
    expect(run(entries, [woman])?.reference.kcal).toBe(2100);
    expect(run(entries)?.reference.kcal).toBe(2050);
    const man: Person = { ...woman, id: id(8), sex: 'm' };
    expect(run(entries, [woman, man])?.reference.kcal).toBe(2400);
  });
});

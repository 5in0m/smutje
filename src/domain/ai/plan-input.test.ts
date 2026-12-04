// Tests what „Frag Smutje“ sends to the AI with invented recipes, pantry and foods: candidates without blocks, at most 50, no amounts, expiring and leftovers by date (M6, ADR-039).
import { describe, expect, it } from 'vitest';
import type { Food, PantryItem, Recipe } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import type { Score } from '../planner/types.ts';
import {
  expiringFoods,
  leftoverTitles,
  MAX_AI_CANDIDATES,
  pickCandidates,
  planWishInput,
} from './plan-input.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = '2026-11-25';
const food = (foodId: string, name: string, season: number[]): Food => ({
  id: foodId,
  name,
  synonyms: [],
  aisle: 'gemuese',
  season,
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
});
const FOODS = [food('kuerbis', 'Kürbis', [9, 10, 11]), food('spargel', 'Spargel', [5])];
const recipe = (n: number, title: string, extra: Partial<Recipe> = {}): Recipe => ({
  id: id(n),
  status: 'approved',
  title,
  basis: { kind: 'person' },
  ingredients: [{ name: 'Kürbis', amount: 300, unit: 'g', foodId: 'kuerbis' }],
  steps: ['Kochen.'],
  tags: ['schnell'],
  source: { kind: 'editor' },
  reviewNotes: [],
  ...extra,
});
const item = (n: number, extra: Partial<PantryItem>): PantryItem => ({
  id: id(200 + n),
  name: 'Erfundenes',
  locationId: 'kuehlschrank',
  staple: false,
  ...extra,
});
const score = (n: number, points: number, blocks: Score['blocks'] = []): Score => ({
  recipeId: id(n),
  points,
  reasons: [],
  blocks,
  blockParams: {},
});

describe('pickCandidates', () => {
  it('keeps only recipes without a block at any place, best points first', () => {
    const picked = pickCandidates([
      [score(1, 10), score(2, 50), score(3, 30, ['intolerance'])],
      [score(1, 60), score(2, 20), score(3, 90)],
    ]);
    expect(picked).toEqual([id(1), id(2)]);
  });

  it('takes at most 50', () => {
    const many = Array.from({ length: 80 }, (_, n) => score(n + 1, n));
    const picked = pickCandidates([many]);
    expect(picked).toHaveLength(MAX_AI_CANDIDATES);
    expect(picked[0]).toBe(id(80));
  });

  it('has nothing without places', () => {
    expect(pickCandidates([])).toEqual([]);
  });
});

describe('expiringFoods and leftoverTitles', () => {
  const pantry = [
    item(1, { foodId: 'kuerbis', amount: 300, unit: 'g', bestBefore: '2026-11-27' }),
    item(2, { name: 'Joghurt erfunden', bestBefore: '2026-11-26' }),
    item(3, { name: 'Später', bestBefore: '2026-12-20' }),
    item(4, { name: 'Rest', bestBefore: '2026-11-26', leftover: { recipeId: id(1), portions: 2 } }),
    item(5, {
      name: 'Alter Rest',
      bestBefore: '2026-11-20',
      leftover: { recipeId: id(1), portions: 1 },
    }),
  ];

  it('names the foods that expire within soonDays, by date, without leftovers', () => {
    const foods = new Map(FOODS.map((f) => [f.id, f]));
    expect(expiringFoods(pantry, foods, TODAY, 3)).toEqual([
      { food: 'Joghurt erfunden', date: '2026-11-26' },
      { food: 'Kürbis', date: '2026-11-27' },
    ]);
  });

  it('names leftovers still good today by the title of their recipe', () => {
    const titles = new Map([[id(1), 'Kürbissuppe']]);
    expect(leftoverTitles(pantry, titles, TODAY)).toEqual([
      { title: 'Kürbissuppe', date: '2026-11-26' },
    ]);
  });
});

describe('planWishInput', () => {
  it('carries titles, tags and minutes, the season, but no amounts', () => {
    const input = planWishInput({
      wish: '  Heute keine Pasta  ',
      today: TODAY,
      slots: [{ date: TODAY, mealId: 'abend' }],
      meals: defaultSettings.meals,
      recipes: [recipe(1, 'Kürbissuppe', { totalMinutes: 30 }), recipe(2, 'Pasta')],
      perSlot: [[score(1, 20), score(2, 10)]],
      pantry: [item(1, { foodId: 'kuerbis', amount: 300, unit: 'g', bestBefore: '2026-11-26' })],
      foods: FOODS,
      soonDays: 3,
    });
    expect(input).toEqual({
      wish: 'Heute keine Pasta',
      today: TODAY,
      slots: [{ date: TODAY, mealId: 'abend', mealName: 'Abend' }],
      candidates: [
        { id: id(1), title: 'Kürbissuppe', tags: ['schnell'], minutes: 30 },
        { id: id(2), title: 'Pasta', tags: ['schnell'], minutes: null },
      ],
      expiring: [{ food: 'Kürbis', date: '2026-11-26' }],
      leftovers: [],
      inSeason: ['Kürbis'],
    });
    expect(JSON.stringify(input)).not.toContain('300');
  });

  it('cuts the wish to 500 characters', () => {
    const input = planWishInput({
      wish: 'x'.repeat(600),
      today: TODAY,
      slots: [],
      meals: defaultSettings.meals,
      recipes: [],
      perSlot: [],
      pantry: [],
      foods: [],
      soonDays: 3,
    });
    expect(input.wish).toHaveLength(500);
  });
});

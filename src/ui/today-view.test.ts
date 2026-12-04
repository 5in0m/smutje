// Tests the next entry on „Heute“ with made-up meals and entries (step U3).
import { describe, expect, it } from 'vitest';
import type { Meal, PlanEntry } from '../domain/model/schema.ts';
import { nextEntry } from './today-view.ts';

const meals: Meal[] = [
  { id: 'fruehstueck', name: 'Frühstück', planned: true, from: '07:00', to: '09:00' },
  { id: 'mittag', name: 'Mittag', planned: true, from: '12:00', to: '13:00', latest: '14:00' },
  { id: 'abend', name: 'Abend', planned: true, from: '18:00', to: '19:00', latest: '20:00' },
];

const id = (n: number): string => `00000000-0000-4000-8000-00000000000${String(n)}`;
const recipe = '00000000-0000-4000-8000-000000000101';

const lunch: PlanEntry = {
  id: id(1),
  date: '2026-11-24',
  mealId: 'mittag',
  recipeId: recipe,
  persons: 2,
  cooked: true,
};
const dinner: PlanEntry = {
  id: id(2),
  date: '2026-11-24',
  mealId: 'abend',
  recipeId: recipe,
  persons: 2,
  cooked: false,
};
const dinnerText: PlanEntry = {
  id: id(3),
  date: '2026-11-24',
  mealId: 'abend',
  text: 'Brotzeit',
  persons: 2,
  cooked: false,
};
const entries = [lunch, dinnerText, dinner];

describe('nextEntry', () => {
  it('takes the open dinner with a recipe in the afternoon and late at night', () => {
    expect(nextEntry(entries, meals, '15:00')).toBe(dinner);
    expect(nextEntry(entries, meals, '23:30')).toBe(dinner);
  });

  it('leaves out a prepared entry: it is ready, not to cook', () => {
    const ready = { ...dinner, prepared: { takes: [], leftoverItemId: id(9) } };
    expect(nextEntry([ready], meals, '15:00')).toBeUndefined();
    expect(nextEntry([ready, { ...dinner, id: id(7) }], meals, '15:00')?.id).toBe(id(7));
  });

  it('is empty when everything is cooked', () => {
    const cooked = entries.map((e) => ({ ...e, cooked: true }));
    expect(nextEntry(cooked, meals, '15:00')).toBeUndefined();
  });

  it('leaves out earlier meals and orders by time, then id', () => {
    const openLunch = { ...lunch, cooked: false };
    expect(nextEntry([openLunch, dinner], meals, '12:30')).toBe(openLunch);
    expect(nextEntry([openLunch], meals, '15:00')).toBeUndefined();
    const early = { ...dinner, id: id(4), time: '18:00' };
    const late = { ...dinner, id: id(5), time: '19:30' };
    expect(nextEntry([late, dinner, early], meals, '15:00')).toBe(early);
    expect(nextEntry([{ ...dinner, id: id(6) }, dinner], meals, '15:00')).toBe(dinner);
  });
});

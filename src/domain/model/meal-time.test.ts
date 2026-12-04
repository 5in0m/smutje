// Tests the times of a meal: window, entry defaults, minutes per weekday, a recipe's time (M1), the meal at a time of day (P23).
import { describe, expect, it } from 'vitest';
import {
  cookMinutesOn,
  entryDefaults,
  mealAt,
  minutesBetween,
  recipeMinutes,
} from './meal-time.ts';
import type { Meal } from './schema.ts';
import { defaultSettings } from './settings.ts';

const abend = defaultSettings.meals.find((meal) => meal.id === 'abend') as Meal;

describe('minutesBetween', () => {
  it('counts the minutes of a window', () => {
    expect(minutesBetween('18:00', '19:00')).toBe(60);
    expect(minutesBetween('07:30', '08:00')).toBe(30);
  });
});

describe('entryDefaults', () => {
  it('takes the start of the window and its length', () => {
    expect(entryDefaults(abend)).toEqual({ time: '18:00', minutes: 60 });
  });

  it('gives at least 5 minutes', () => {
    const meal: Meal = { id: 'x', name: 'X', planned: true, from: '07:30', to: '07:32' };
    expect(entryDefaults(meal)).toEqual({ time: '07:30', minutes: 5 });
  });

  it('is empty without a window', () => {
    expect(entryDefaults({ id: 'x', name: 'X', planned: true, from: '07:30' })).toEqual({});
  });
});

describe('cookMinutesOn', () => {
  it('reads the minutes of the weekday', () => {
    expect(cookMinutesOn(abend, '2026-11-24')).toBe(45); // Tuesday
    expect(cookMinutesOn(abend, '2026-11-28')).toBe(90); // Saturday
    expect(cookMinutesOn(abend, '2026-11-29')).toBe(90); // Sunday
  });

  it('has no limit without cookMinutes', () => {
    expect(cookMinutesOn({ id: 'x', name: 'X', planned: true }, '2026-11-24')).toBeUndefined();
  });
});

describe('mealAt', () => {
  it.each([
    ['06:00', 'fruehstueck'],
    ['07:45', 'fruehstueck'],
    ['12:45', 'mittag'],
    ['15:00', 'abend'],
    ['18:59', 'abend'],
    ['23:30', 'abend'],
  ])('at %s cooks for %s', (time, meal) => {
    expect(mealAt(defaultSettings.meals, time)).toBe(meal);
  });

  it('takes the first meal when none has times', () => {
    const meals: Meal[] = [
      { id: 'a', name: 'A', planned: true },
      { id: 'b', name: 'B', planned: true },
    ];
    expect(mealAt(meals, '12:00')).toBe('a');
  });

  it('holds the time until the latest time, the first in order wins', () => {
    const meals: Meal[] = [
      { id: 'spaet', name: 'Spät', planned: true, from: '18:30', to: '19:00' },
      { id: 'abend', name: 'Abend', planned: true, from: '18:00', to: '18:30', latest: '20:00' },
    ];
    expect(mealAt(meals, '18:45')).toBe('spaet');
    expect(mealAt(meals, '19:30')).toBe('abend');
  });
});

describe('recipeMinutes', () => {
  it('prefers the total, else adds preparation and cooking', () => {
    expect(recipeMinutes({ totalMinutes: 50, prepMinutes: 10 })).toBe(50);
    expect(recipeMinutes({ prepMinutes: 10, cookMinutes: 25 })).toBe(35);
    expect(recipeMinutes({ cookMinutes: 20 })).toBe(20);
    expect(recipeMinutes({})).toBeUndefined();
  });
});

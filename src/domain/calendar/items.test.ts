// Tests the dates of a shopping trip, the calendar items of meals, trips and special days and their order (T1, T3).
import { describe, expect, it } from 'vitest';
import { defaultOccasionTypes } from '../model/occasion-types.ts';
import type { Meal, Occasion, PlanEntry, ShoppingTrip } from '../model/schema.ts';
import { addDays } from '../model/week.ts';
import { calendarItems, nearOccasions, occasionDates, tripDates } from './items.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const trip: ShoppingTrip = {
  id: id(1),
  date: '2026-11-28',
  time: '10:00',
  minutes: 60,
  repeatWeekly: true,
  until: '2026-12-19',
  skip: ['2026-12-12'],
};
const meals: Meal[] = [
  { id: 'fruehstueck', name: 'Frühstück', planned: true },
  { id: 'mittag', name: 'Mittag', planned: true, from: '12:30' },
  { id: 'abend', name: 'Abend', planned: true, from: '18:30' },
];
const entry = (n: number, mealId: string, extra: Partial<PlanEntry> = {}): PlanEntry => ({
  id: id(n),
  date: '2026-11-28',
  mealId,
  text: `Gericht ${String(n)}`,
  persons: 2,
  cooked: false,
  ...extra,
});

/** An entry with a recipe and without text. */
const withRecipe = (n: number, recipeId: string): PlanEntry => ({
  id: id(n),
  date: '2026-11-28',
  mealId: 'abend',
  recipeId,
  persons: 2,
  cooked: false,
});

describe('tripDates', () => {
  it('repeats weekly up to until, without skipped dates', () => {
    expect(tripDates(trip, '2026-11-23', '2026-12-31')).toEqual([
      '2026-11-28',
      '2026-12-05',
      '2026-12-19',
    ]);
  });

  it('gives the first date only once without repeatWeekly', () => {
    const once: ShoppingTrip = { ...trip, repeatWeekly: false, skip: [] };
    delete once.until;
    expect(tripDates(once, '2026-11-23', '2026-12-31')).toEqual(['2026-11-28']);
  });

  it('starts at from', () => {
    expect(tripDates(trip, '2026-11-29', '2026-12-31')).toEqual(['2026-12-05', '2026-12-19']);
    expect(tripDates(trip, '2026-12-06', '2026-12-18')).toEqual([]);
  });
});

describe('calendarItems', () => {
  it('sorts trip, meal with window, meal with time, meal without any time', () => {
    const items = calendarItems({
      from: '2026-11-28',
      to: '2026-11-28',
      entries: [entry(2, 'fruehstueck'), entry(3, 'abend', { time: '18:00' }), entry(4, 'mittag')],
      trips: [trip],
      recipeTitles: new Map(),
      meals,
    });
    expect(items.map((item) => [item.key, item.time])).toEqual([
      [`trip-${id(1)}-2026-11-28`, '10:00'],
      [`meal-${id(4)}`, '12:30'],
      [`meal-${id(3)}`, '18:00'],
      [`meal-${id(2)}`, undefined],
    ]);
    expect(items[0]?.title).toBe('Einkauf');
  });

  it('takes the recipe title, else the text, else an empty title', () => {
    const items = calendarItems({
      from: '2026-11-28',
      to: '2026-11-28',
      entries: [withRecipe(5, id(9)), withRecipe(6, id(8)), entry(7, 'mittag')],
      trips: [{ ...trip, title: 'Wochenmarkt' }],
      recipeTitles: new Map([[id(9), 'Linsensuppe']]),
      meals,
    });
    expect(Object.fromEntries(items.map((item) => [item.id, item.title]))).toEqual({
      [id(1)]: 'Wochenmarkt',
      [id(5)]: 'Linsensuppe',
      [id(6)]: '',
      [id(7)]: 'Gericht 7',
    });
  });

  it('leaves out entries outside the range', () => {
    const items = calendarItems({
      from: '2026-11-29',
      to: '2026-12-04',
      entries: [entry(2, 'abend')],
      trips: [trip],
      recipeTitles: new Map(),
      meals,
    });
    expect(items).toEqual([]);
  });
});

describe('special days (T3)', () => {
  const erika = (birthday: { month: number; day: number; year?: number }) => ({
    personId: id(9),
    name: 'Erika',
    birthday,
  });
  const base = { entries: [], trips: [], recipeTitles: new Map<string, string>(), meals };

  it('puts a birthday of 29 February on the 28th in a year without it', () => {
    const items = calendarItems({
      ...base,
      from: '2027-02-01',
      to: '2027-03-31',
      birthdays: [erika({ month: 2, day: 29 })],
      types: defaultOccasionTypes,
    });
    const birthday = items.find((item) => item.key.startsWith('birthday-'));
    expect(birthday).toMatchObject({
      date: '2027-02-28',
      key: `birthday-${id(9)}-2027`,
      title: 'Geburtstag Erika',
      typeId: 'geburtstag',
      allDay: true,
      readOnly: true,
    });
  });

  it('adds the age with a year of birth', () => {
    const items = calendarItems({
      ...base,
      from: '2026-05-01',
      to: '2026-05-31',
      birthdays: [erika({ month: 5, day: 3, year: 1986 })],
      types: defaultOccasionTypes,
    });
    expect(items.find((item) => item.typeId === 'geburtstag')?.title).toBe('Geburtstag Erika (40)');
  });

  it('repeats own occasions and leaves special days out without types', () => {
    const party: Occasion = {
      id: id(7),
      title: 'Spieleabend',
      typeId: 'gibt-es-nicht',
      date: '2026-12-02',
      repeat: 'weekly',
    };
    const items = calendarItems({
      ...base,
      from: '2026-12-01',
      to: '2026-12-20',
      occasions: [party],
      types: defaultOccasionTypes,
    });
    const own = items.filter((item) => item.id === id(7));
    expect(own.map((item) => item.date)).toEqual(['2026-12-02', '2026-12-09', '2026-12-16']);
    expect(own[0]?.typeId).toBe('eigener');
    expect(
      calendarItems({ ...base, from: '2026-12-01', to: '2026-12-20', occasions: [party] }),
    ).toEqual([]);
  });

  it('shows yearly occasions every year', () => {
    const day: Occasion = {
      id: id(8),
      title: 'Hochzeitstag',
      typeId: 'feier',
      date: '2020-02-29',
      repeat: 'yearly',
    };
    expect(occasionDates(day, '2026-01-01', '2028-12-31')).toEqual([
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ]);
  });

  describe('nearOccasions', () => {
    const near = (date: string, birthdays: ReturnType<typeof erika>[] = []) =>
      nearOccasions({
        date,
        items: calendarItems({
          ...base,
          from: date,
          to: addDays(date, 60),
          birthdays,
          types: defaultOccasionTypes,
        }),
        types: defaultOccasionTypes,
      });

    it('has Advent on 10 December, not Christmas (no lead days)', () => {
      const list = near('2026-12-10');
      expect(list.map((o) => o.typeId)).toEqual(['advent']);
      expect(list[0]?.days).toBe(0);
    });

    it('has a birthday seven days ahead, not eight', () => {
      const birthdays = [erika({ month: 12, day: 15 })];
      expect(near('2026-12-08', birthdays).find((o) => o.typeId === 'geburtstag')).toMatchObject({
        days: 7,
        tags: ['kuchen', 'torte'],
      });
      expect(near('2026-12-07', birthdays).some((o) => o.typeId === 'geburtstag')).toBe(false);
    });
  });
});

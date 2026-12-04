// Tests the pure pantry functions with fixed dates (today = 2026-11-20, soonDays = 3) (ADR-011).
import { describe, expect, it } from 'vitest';
import {
  daysUntil,
  expiringSoon,
  expiryState,
  groupByLocation,
  sortPantry,
  locationFor,
  suggestLocation,
} from './pantry.ts';
import type { PantryItem } from './schema.ts';

const TODAY = '2026-11-20';
const SOON = 3;
const item = (
  id: string,
  name: string,
  bestBefore?: string,
  locationId = 'kuehlschrank',
): PantryItem => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  name,
  locationId,
  staple: false,
  ...(bestBefore === undefined ? {} : { bestBefore }),
});
const defaults = [{ id: 'kuehlschrank' }, { id: 'tiefkuehler' }, { id: 'vorratsschrank' }];

describe('daysUntil', () => {
  it('counts whole days, negative when expired', () => {
    expect(daysUntil('2026-11-23', TODAY)).toBe(3);
    expect(daysUntil('2026-11-19', TODAY)).toBe(-1);
    expect(daysUntil('2026-11-20', TODAY)).toBe(0);
  });

  it('crosses month ends and leap days', () => {
    expect(daysUntil('2026-12-01', '2026-11-30')).toBe(1);
    expect(daysUntil('2028-03-01', '2028-02-28')).toBe(2);
  });
});

describe('expiryState', () => {
  it('names the state by days left', () => {
    expect(expiryState('2026-11-19', TODAY, SOON)).toBe('expired');
    expect(expiryState('2026-11-20', TODAY, SOON)).toBe('soon');
    expect(expiryState('2026-11-23', TODAY, SOON)).toBe('soon');
    expect(expiryState('2026-11-24', TODAY, SOON)).toBe('ok');
    expect(expiryState(undefined, TODAY, SOON)).toBe('none');
  });
});

describe('locationFor', () => {
  it('takes the own location of the food', () => {
    expect(locationFor({ aisle: 'kuehlregal', locationId: 'tiefkuehler' }, defaults)).toBe(
      'tiefkuehler',
    );
  });

  it('falls back to the aisle for an unknown own location or none', () => {
    expect(locationFor({ aisle: 'kuehlregal', locationId: 'dachboden' }, defaults)).toBe(
      'kuehlschrank',
    );
    expect(locationFor({ aisle: 'tiefkuehl' }, defaults)).toBe('tiefkuehler');
    expect(locationFor(undefined, defaults)).toBe('vorratsschrank');
  });
});

describe('suggestLocation', () => {
  it('maps the aisle to a location and falls back to the first one', () => {
    expect(suggestLocation('kuehlregal', defaults)).toBe('kuehlschrank');
    expect(suggestLocation('tiefkuehl', defaults)).toBe('tiefkuehler');
    expect(suggestLocation('obst', defaults)).toBe('vorratsschrank');
    expect(suggestLocation(undefined, defaults)).toBe('vorratsschrank');
    expect(suggestLocation('kuehlregal', [{ id: 'keller' }])).toBe('keller');
  });

  it('puts household articles into the bath or the household cupboard (P29)', () => {
    const withBath = [...defaults, { id: 'bad' }, { id: 'haushaltsschrank' }];
    expect(suggestLocation('drogerie', withBath)).toBe('bad');
    expect(suggestLocation('haushalt', withBath)).toBe('haushaltsschrank');
    expect(suggestLocation('garten', withBath)).toBe('haushaltsschrank');
    expect(suggestLocation('sonstiges', withBath)).toBe('vorratsschrank');
    expect(suggestLocation('drogerie', defaults)).toBe('vorratsschrank');
    expect(suggestLocation('garten', [{ id: 'keller' }])).toBe('keller');
  });
});

const five = [
  item('1', 'Reis'),
  item('2', 'Milch', '2026-11-22'),
  item('3', 'Joghurt', '2026-11-18'),
  item('4', 'Butter', '2026-12-24'),
  item('5', 'Apfel', '2026-11-22'),
];

describe('sortPantry', () => {
  it('orders expired, soon, ok, without date; same date by name', () => {
    expect(sortPantry(five, TODAY, SOON).map((i) => i.name)).toEqual([
      'Joghurt',
      'Apfel',
      'Milch',
      'Butter',
      'Reis',
    ]);
  });

  it('does not change its input', () => {
    const copy = [...five];
    sortPantry(five, TODAY, SOON);
    expect(five).toEqual(copy);
  });
});

describe('expiringSoon', () => {
  it('lists expired and soon by date, then name, and leaves out the rest', () => {
    expect(expiringSoon(five, TODAY, SOON).map((i) => i.name)).toEqual([
      'Joghurt',
      'Apfel',
      'Milch',
    ]);
  });
});

describe('groupByLocation', () => {
  it('follows the order of the locations, drops empty ones, puts unknown ones last', () => {
    const items = [
      item('1', 'Reis', undefined, 'vorratsschrank'),
      item('2', 'Milch', undefined, 'kuehlschrank'),
      item('3', 'Alt', undefined, 'gibt-es-nicht'),
    ];
    const locations = [
      { id: 'kuehlschrank', name: 'Kühlschrank' },
      { id: 'tiefkuehler', name: 'Tiefkühler' },
      { id: 'vorratsschrank', name: 'Vorratsschrank' },
    ];
    const groups = groupByLocation(items, locations);
    expect(groups.map((g) => g.location.id)).toEqual(['kuehlschrank', 'vorratsschrank', '']);
    expect(groups[2]?.location).toEqual({ id: '', name: '' });
    expect(groups[2]?.items.map((i) => i.name)).toEqual(['Alt']);
  });
});

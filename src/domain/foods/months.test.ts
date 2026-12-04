// Tests the month rules of a food: season within available months, and the month text (ADR-022).
import { describe, expect, it } from 'vitest';
import { monthsText, toggleAvailable, toggleSeason } from './months.ts';

// Same values as `de.months.short`; domain does not import the interface.
const names = [
  'Jan.',
  'Feb.',
  'März',
  'Apr.',
  'Mai',
  'Juni',
  'Juli',
  'Aug.',
  'Sept.',
  'Okt.',
  'Nov.',
  'Dez.',
] as const;

describe('toggleAvailable', () => {
  it('removes the month from season too', () => {
    expect(toggleAvailable({ available: [4, 5, 6], season: [5, 6] }, 6)).toEqual({
      available: [4, 5],
      season: [5],
    });
  });

  it('keeps the last available month', () => {
    expect(toggleAvailable({ available: [5], season: [5] }, 5)).toBe('last-month');
  });

  it('adds a month in order', () => {
    expect(toggleAvailable({ available: [9, 3], season: [] }, 5)).toEqual({
      available: [3, 5, 9],
      season: [],
    });
  });
});

describe('toggleSeason', () => {
  it('adds the month to available too', () => {
    expect(toggleSeason({ available: [5], season: [] }, 7)).toEqual({
      available: [5, 7],
      season: [7],
    });
  });

  it('removes the month only from season', () => {
    expect(toggleSeason({ available: [5, 7], season: [7] }, 7)).toEqual({
      available: [5, 7],
      season: [],
    });
  });

  it('does not add a month twice', () => {
    expect(toggleSeason({ available: [5, 7], season: [] }, 7)).toEqual({
      available: [5, 7],
      season: [7],
    });
  });
});

describe('monthsText', () => {
  it.each([
    [[5, 6, 7], 'Mai bis Juli'],
    [[11, 12, 1, 2], 'Nov. bis Feb.'],
    [[3], 'März'],
    [[1, 2, 6], 'Jan. bis Feb., Juni'],
    [[6, 11, 12, 1], 'Juni, Nov. bis Jan.'],
    [[12, 1], 'Dez. bis Jan.'],
    [[1, 12, 6], 'Juni, Dez. bis Jan.'],
  ])('%j → %s', (months, expected) => {
    expect(monthsText(months, names)).toBe(expected);
  });

  it('names no and all months', () => {
    expect(monthsText([], names)).toBe('none');
    expect(monthsText([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], names)).toBe('all');
  });
});

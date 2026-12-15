// Tests the date functions of the week plan, across month, year and leap day.
import { describe, expect, it } from 'vitest';
import { addDays, viewDays, weekDays, weekdayOf } from './week.ts';

describe('weekdayOf', () => {
  it('counts Monday as 1 and Sunday as 7', () => {
    expect(weekdayOf('2026-11-20')).toBe(5);
    expect(weekdayOf('2026-11-16')).toBe(1);
    expect(weekdayOf('2026-11-22')).toBe(7);
  });
});

describe('weekDays', () => {
  it('starts on Monday', () => {
    const days = weekDays('2026-11-20', 1);
    expect(days).toHaveLength(7);
    expect(days[0]).toBe('2026-11-16');
    expect(days[6]).toBe('2026-11-22');
  });

  it('starts on Sunday', () => {
    const days = weekDays('2026-11-20', 7);
    expect(days[0]).toBe('2026-11-15');
    expect(days[6]).toBe('2026-11-21');
  });

  it('crosses the end of the year', () => {
    expect(weekDays('2026-12-31', 1)).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('starts on the day itself when it is the first day of the week', () => {
    expect(weekDays('2026-11-16', 1)[0]).toBe('2026-11-16');
  });
});

describe('addDays', () => {
  it.each([
    ['2026-12-31', 1, '2027-01-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-03-01', -1, '2026-02-28'],
    ['2026-11-20', -14, '2026-11-06'],
  ])('%s + %i = %s', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });
});

describe('viewDays', () => {
  it('starts today and shows the six days after', () => {
    expect(viewDays('2026-12-16', 'today', 1)).toEqual([
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ]);
  });

  it('starts on the week start when asked', () => {
    const days = viewDays('2026-12-16', 'weekStart', 1);
    expect(days[0]).toBe('2026-12-14');
    expect(days[6]).toBe('2026-12-20');
  });

  it('crosses the end of the year', () => {
    expect(viewDays('2026-12-29', 'today', 1).at(-1)).toBe('2027-01-04');
  });
});

// Tests for the festive logo by date (Y1, ADR-069): only fixed dates, no clock.
import { expect, it } from 'vitest';
import { de } from './i18n/de.ts';
import { LOGO_SRC, logoOn, type Occasion, OCCASIONS, occasionOn } from './occasion-logo.ts';

it('every occasion has MM-DD days, from not after to, and its own id', () => {
  for (const { from, to } of OCCASIONS) {
    expect(from).toMatch(/^\d{2}-\d{2}$/);
    expect(to).toMatch(/^\d{2}-\d{2}$/);
    expect(from <= to).toBe(true);
  }
  expect(new Set(OCCASIONS.map(({ id }) => id)).size).toBe(OCCASIONS.length);
});

it('finds Advent from the 1st to the 24th of December', () => {
  expect(occasionOn('2026-12-01', OCCASIONS)).toBe('advent');
  expect(occasionOn('2026-12-24', OCCASIONS)).toBe('advent');
  expect(occasionOn('2026-11-30', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2026-12-25', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2028-02-29', OCCASIONS)).toBeUndefined();
});

it('takes a single day before a period, else the first', () => {
  const list: Occasion<string>[] = [
    { id: 'week', from: '10-25', to: '10-31' },
    { id: 'day', from: '10-28', to: '10-28' },
    { id: 'later', from: '10-27', to: '10-29' },
  ];
  expect(occasionOn('2026-10-28', list)).toBe('day');
  expect(occasionOn('2026-10-27', list)).toBe('week');
  expect(occasionOn('2026-10-25', list)).toBe('week');
});

it('finds Pi-Day, Towel Day and Halloween on their days only', () => {
  expect(occasionOn('2026-03-13', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2026-03-14', OCCASIONS)).toBe('pi-day');
  expect(occasionOn('2026-03-15', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2026-05-24', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2026-05-25', OCCASIONS)).toBe('towel-day');
  expect(occasionOn('2026-05-26', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2026-10-24', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2026-10-25', OCCASIONS)).toBe('halloween');
  expect(occasionOn('2026-10-31', OCCASIONS)).toBe('halloween');
  expect(occasionOn('2026-11-01', OCCASIONS)).toBeUndefined();
});

it('finds April Fools on the 1st of April only', () => {
  expect(occasionOn('2027-03-31', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2027-04-01', OCCASIONS)).toBe('april-fools');
  expect(occasionOn('2027-04-02', OCCASIONS)).toBeUndefined();
});

it('finds Pirate Day on the 19th of September only', () => {
  expect(occasionOn('2027-09-18', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2027-09-19', OCCASIONS)).toBe('pirate-day');
  expect(occasionOn('2027-09-20', OCCASIONS)).toBeUndefined();
});

it('finds New Year’s Eve on the 31st of December only, Advent before it', () => {
  expect(occasionOn('2026-12-30', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2026-12-31', OCCASIONS)).toBe('new-years-eve');
  expect(occasionOn('2027-01-01', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2026-12-24', OCCASIONS)).toBe('advent');
});

it('gives the festive picture in Advent and the usual logo otherwise', () => {
  expect(logoOn('2026-12-31')).toEqual({
    src: '/anlass/new-years-eve-320.png',
    alt: de.brand.occasions['new-years-eve'],
  });
  expect(logoOn('2026-12-07')).toEqual({
    src: '/anlass/advent-320.png',
    alt: de.brand.occasions.advent,
  });
  expect(logoOn('2026-05-25')).toEqual({
    src: '/anlass/towel-day-320.png',
    alt: de.brand.occasions['towel-day'],
  });
  expect(logoOn('2026-07-01')).toEqual({ src: LOGO_SRC, alt: de.brand.logo });
});

it('names Smutje in every festive text', () => {
  for (const text of Object.values(de.brand.occasions)) {
    expect(text.startsWith(de.brand.logo)).toBe(true);
  }
});

it('finds Pizza Day, midsummer and Cat Day on their days only (Y4)', () => {
  expect(occasionOn('2027-02-08', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2027-02-09', OCCASIONS)).toBe('pizza-day');
  expect(occasionOn('2027-02-10', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2027-06-20', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2027-06-21', OCCASIONS)).toBe('midsummer');
  expect(occasionOn('2027-06-28', OCCASIONS)).toBe('midsummer');
  expect(occasionOn('2027-06-29', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2027-08-07', OCCASIONS)).toBeUndefined();
  expect(occasionOn('2027-08-08', OCCASIONS)).toBe('cat-day');
  expect(occasionOn('2027-08-09', OCCASIONS)).toBeUndefined();
});

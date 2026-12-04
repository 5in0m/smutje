// Tests the month grid and month arithmetic (T1).
import { expect, it } from 'vitest';
import { addMonths, monthGrid, monthOf } from './month.ts';

it('builds 42 days from the Monday before the 1st', () => {
  const grid = monthGrid('2026-12', 1);
  expect(grid).toHaveLength(42);
  expect(grid[0]).toBe('2026-11-30');
  expect(grid[41]).toBe('2027-01-10');
});

it('starts on Sunday with weekStart 7', () => {
  expect(monthGrid('2026-12', 7)[0]).toBe('2026-11-29');
});

it('starts on the 1st when it is the first day of the week', () => {
  expect(monthGrid('2026-06', 1)[0]).toBe('2026-06-01');
});

it('adds and takes months across years', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01');
  expect(addMonths('2026-01', -1)).toBe('2025-12');
  expect(addMonths('2026-05', -17)).toBe('2024-12');
  expect(monthOf('2026-12-24')).toBe('2026-12');
});

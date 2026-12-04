// Tests the local date of the interface clock (ARCHITECTURE.md §3).
import { expect, it } from 'vitest';
import { localDate } from './clock.ts';

it('takes the calendar date of the time zone', () => {
  expect(localDate('2026-11-20T22:30:00.000Z', 'Europe/Berlin')).toBe('2026-11-20');
  expect(localDate('2026-11-20T23:30:00.000Z', 'Europe/Berlin')).toBe('2026-11-21');
  expect(localDate('2026-03-01T03:00:00.000Z', 'America/New_York')).toBe('2026-02-28');
  expect(localDate('2026-01-05T00:00:00.000Z', 'UTC')).toBe('2026-01-05');
});

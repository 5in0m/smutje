// Tests the time of the last sync in the time zone of the device (ADR-017).
import { expect, it } from 'vitest';
import { formatMoment, formatStand } from './format-stand.ts';

const NOW = '2026-11-20T13:00:00Z';
const BERLIN = 'Europe/Berlin';

it.each([
  ['the same day', '2026-11-20T13:32:00Z', 'heute 14:32'],
  ['the day before', '2026-11-19T17:05:00Z', 'gestern 18:05'],
  ['an earlier day', '2026-11-12T08:10:00Z', '12.11. 09:10'],
  ['another year', '2025-11-12T08:10:00Z', '12.11.2025 09:10'],
  [
    'just after midnight in Berlin, still the day before in UTC',
    '2026-11-19T23:30:00Z',
    'heute 00:30',
  ],
])('shows %s', (_name, at, expected) => {
  expect(formatStand(at, NOW, BERLIN)).toBe(expected);
});

it('shows a moment as day and time in the time zone', () => {
  expect(formatMoment('2026-11-21T09:15:00Z', BERLIN)).toBe('21.11. 10:15');
  expect(formatMoment('2026-11-20T23:30:00Z', BERLIN)).toBe('21.11. 00:30');
});

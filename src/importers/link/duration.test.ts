// Tests reading ISO 8601 durations.
import { describe, expect, it } from 'vitest';
import { parseIsoDuration } from './duration.ts';

describe('parseIsoDuration', () => {
  it.each([
    ['PT1H30M', 90],
    ['PT45M', 45],
    ['P0DT2H', 120],
    ['PT90S', 2],
    ['P1D', 1440],
    ['pt20m', 20],
  ])('%s is %i minutes', (text, expected) => {
    expect(parseIsoDuration(text)).toBe(expected);
  });

  it.each(['PT', 'P', 'abc', '', '45'])('%j is not a duration', (text) => {
    expect(parseIsoDuration(text)).toBeUndefined();
  });
});

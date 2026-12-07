// Tests the default distance between two meals by rating: 👍 or none (M2, ADR-068).
import { describe, expect, it } from 'vitest';
import { DEFAULT_MIN_DAYS, defaultMinDays } from './rating.ts';

describe('defaultMinDays', () => {
  it('is 1 day for 👍 and 7 for everything else', () => {
    expect(defaultMinDays(3)).toBe(DEFAULT_MIN_DAYS.three);
    expect(defaultMinDays(2)).toBe(7);
    expect(defaultMinDays(1)).toBe(7);
    expect(defaultMinDays(undefined)).toBe(7);
  });
});

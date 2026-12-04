// Tests the default distance between two meals by stars (M2).
import { describe, expect, it } from 'vitest';
import { DEFAULT_MIN_DAYS, defaultMinDays } from './rating.ts';

describe('defaultMinDays', () => {
  it('is 1 day for three stars, 14 for two and 7 for none or one star', () => {
    expect(defaultMinDays(3)).toBe(DEFAULT_MIN_DAYS.three);
    expect(defaultMinDays(2)).toBe(14);
    expect(defaultMinDays(1)).toBe(7);
    expect(defaultMinDays(undefined)).toBe(7);
  });
});

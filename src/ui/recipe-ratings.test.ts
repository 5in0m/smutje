// Tests the taps on stars and the field "Abstand" of the ratings (M2).
import { describe, expect, it } from 'vitest';
import { nextStars, parseMinDays, starsOf } from './recipe-ratings.ts';

describe('nextStars', () => {
  it('sets a star and removes the one that is already set', () => {
    expect(nextStars(undefined, 3)).toBe(3);
    expect(nextStars(1, 2)).toBe(2);
    expect(nextStars(3, 3)).toBeNull();
  });
});

describe('parseMinDays', () => {
  it('reads whole days from 0 to 365 and an empty field as none', () => {
    expect(parseMinDays('')).toEqual({ ok: true, value: null });
    expect(parseMinDays(' 14 ')).toEqual({ ok: true, value: 14 });
    expect(parseMinDays('0')).toEqual({ ok: true, value: 0 });
    expect(parseMinDays('365')).toEqual({ ok: true, value: 365 });
  });

  it('refuses more than 365, negative, decimal and text', () => {
    for (const text of ['366', '-1', '1,5', '2.5', 'abc', '1000']) {
      expect(parseMinDays(text)).toEqual({ ok: false });
    }
  });
});

describe('starsOf', () => {
  it('passes 1 to 3 and nothing else', () => {
    expect(starsOf(2)).toBe(2);
    expect(starsOf(0)).toBeUndefined();
    expect(starsOf(4)).toBeUndefined();
    expect(starsOf(undefined)).toBeUndefined();
  });
});

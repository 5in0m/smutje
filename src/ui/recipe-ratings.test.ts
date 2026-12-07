// Tests the taps on thumbs and the field "Abstand" of the ratings (M2, U28, ADR-068).
import { describe, expect, it } from 'vitest';
import { nextStars, parseMinDays, thumbOf } from './recipe-ratings.ts';

describe('nextStars', () => {
  it('sets a thumb and removes the one that is already set', () => {
    expect(nextStars(undefined, 'up')).toBe(3);
    expect(nextStars('up', 'down')).toBe(1);
    expect(nextStars('up', 'up')).toBeNull();
    expect(nextStars('down', 'down')).toBeNull();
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

describe('thumbOf', () => {
  it('reads 3 as up and 1 as down; an old 2 and nothing are no thumb', () => {
    expect(thumbOf(3)).toBe('up');
    expect(thumbOf(1)).toBe('down');
    expect(thumbOf(2)).toBeUndefined();
    expect(thumbOf(0)).toBeUndefined();
    expect(thumbOf(4)).toBeUndefined();
    expect(thumbOf(undefined)).toBeUndefined();
  });
});

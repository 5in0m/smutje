// Tests for telling a tap on a combobox option from a scroll (E14).
import { describe, expect, it } from 'vitest';
import { isTap } from './combobox-press.ts';

const start = { optionIndex: 2, x: 100, y: 200 };

describe('isTap', () => {
  it('is no tap without a start', () => {
    expect(isTap(undefined, { optionIndex: 2, x: 100, y: 200 })).toBe(false);
  });
  it('is a tap on the same option without movement', () => {
    expect(isTap(start, { optionIndex: 2, x: 100, y: 200 })).toBe(true);
  });
  it('is a tap up to 10 px in each direction', () => {
    expect(isTap(start, { optionIndex: 2, x: 110, y: 210 })).toBe(true);
  });
  it('is no tap after 11 px to the side', () => {
    expect(isTap(start, { optionIndex: 2, x: 111, y: 200 })).toBe(false);
  });
  it('is no tap after 11 px up', () => {
    expect(isTap(start, { optionIndex: 2, x: 100, y: 189 })).toBe(false);
  });
  it('is no tap on another option', () => {
    expect(isTap(start, { optionIndex: 3, x: 100, y: 200 })).toBe(false);
  });
  it('is no tap when the press ends outside every option', () => {
    expect(isTap(start, { optionIndex: undefined, x: 100, y: 200 })).toBe(false);
  });
});

// Tests for the range of the shopping list (P58, E20, ADR-074).
import { describe, expect, it } from 'vitest';
import { defaultRange, rangeText } from './shopping-range.ts';

describe('defaultRange', () => {
  it('keeps a range that still runs', () => {
    const list = { from: '2026-12-14', to: '2026-12-20' };
    expect(defaultRange(list, '2026-12-17')).toEqual(list);
  });
  it('moves a range that ended before today', () => {
    expect(defaultRange({ from: '2026-12-07', to: '2026-12-13' }, '2026-12-17')).toEqual({
      from: '2026-12-17',
      to: '2026-12-23',
    });
  });
  it('keeps a range that ends today', () => {
    const list = { from: '2026-12-11', to: '2026-12-17' };
    expect(defaultRange(list, '2026-12-17')).toEqual(list);
  });
});

describe('rangeText', () => {
  it('names both days', () => {
    expect(rangeText('2026-12-17', '2026-12-20')).toBe('Plan vom Do. 17.12. bis So. 20.12.');
  });
  it('names one day', () => {
    expect(rangeText('2026-12-17', '2026-12-17')).toBe('Plan für Do. 17.12.');
  });
});

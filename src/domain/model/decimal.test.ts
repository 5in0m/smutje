// Table test for parseDecimal (P54).
import { describe, expect, it } from 'vitest';
import { parseDecimal } from './decimal.ts';

describe('parseDecimal', () => {
  it.each<[string, number | undefined]>([
    ['1.000', 1000],
    ['1.000,5', 1000.5],
    ['12.345.678', 12345678],
    ['1,5', 1.5],
    ['1.5', 1.5],
    ['2,000', 2],
    ['1.00', 1],
    ['0,25', 0.25],
    [',5', 0.5],
    [' 3 ', 3],
    ['', undefined],
    ['abc', undefined],
    ['1,000.5', undefined],
    ['1.000.5', undefined],
    ['-1', undefined],
    ['1e3', undefined],
  ])('reads %j as %j', (text, expected) => {
    expect(parseDecimal(text)).toBe(expected);
  });
});

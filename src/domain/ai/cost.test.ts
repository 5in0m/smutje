// Tests prices, cost in micro-dollars, the budget check and the month (ADR-029).
import { describe, expect, it } from 'vitest';
import { budgetReached, costFromTokens, monthOf, priceToMicroPerMTok, usdToMicro } from './cost.ts';

describe('priceToMicroPerMTok', () => {
  it.each<[string, number | undefined]>([
    ['0.0000001', 100000],
    ['0.0000005', 500000],
    ['0', 0],
    ['0.000003', 3000000],
    ['-1', undefined],
    ['abc', undefined],
    ['', undefined],
    ['Infinity', undefined],
  ])('%s gives %s', (price, expected) => {
    expect(priceToMicroPerMTok(price)).toBe(expected);
  });
});

describe('costFromTokens', () => {
  it('rounds to whole micro-dollars', () => {
    const model = { inputMicroUsdPerMTok: 100000, outputMicroUsdPerMTok: 500000 };
    expect(costFromTokens(6000, 1500, model)).toBe(1350);
    expect(costFromTokens(1, 1, model)).toBe(1);
    expect(costFromTokens(0, 0, model)).toBe(0);
  });
});

describe('usdToMicro', () => {
  it('turns dollars into whole micro-dollars', () => {
    expect(usdToMicro(0.00135)).toBe(1350);
    expect(usdToMicro(0)).toBe(0);
    expect(usdToMicro(1.2345674)).toBe(1234567);
  });
});

describe('budgetReached', () => {
  it.each<[number, number, boolean]>([
    [5_000_000, 5, true],
    [4_999_999, 5, false],
    [0, 0, true],
    [0, 0.01, false],
    [10_000, 0.01, true],
  ])('%i µ$ with %f € gives %s', (spent, budget, expected) => {
    expect(budgetReached(spent, budget)).toBe(expected);
  });
});

describe('monthOf', () => {
  it('takes year and month', () => {
    expect(monthOf('2026-11-21T10:00:00.000Z')).toBe('2026-11');
  });
});

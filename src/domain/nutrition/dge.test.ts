// Tests for the reference values of the DGE: group by age, sex and activity (M14, ADR-061).
import { describe, expect, it } from 'vitest';
import { referenceFor } from './dge.ts';

const TODAY = '2026-12-02';

describe('referenceFor', () => {
  it('reads the energy of a woman born 1990 with medium activity', () => {
    const reference = referenceFor(
      { birthday: { month: 6, day: 1, year: 1990 }, sex: 'f', activity: 'mid' },
      TODAY,
    );
    expect(reference.kcal).toBe(2100);
    expect(reference.sodiumMg).toBe(1500);
    expect(reference.fiberMinG).toBe(30);
    expect(reference.fatMaxPct).toBe(30);
    expect(reference.carbsMinPct).toBe(50);
    expect(reference.satFatMaxPct).toBe(10);
    // Salt = sodium × 2.5 / 1000.
    expect((reference.sodiumMg * 2.5) / 1000).toBeCloseTo(3.75);
  });

  it('takes the mean of both sexes, rounded to 10 kcal, without sex; low activity without a value', () => {
    expect(referenceFor({}, TODAY).kcal).toBe(2050);
    expect(referenceFor({ sex: 'm' }, TODAY).kcal).toBe(2300);
    expect(referenceFor({ sex: 'f', activity: 'high' }, TODAY).kcal).toBe(2400);
  });

  it('rounds the mean of both sexes to 10 kcal', () => {
    // 4 to under 7 years, PAL 1,6: (1500 + 1600) / 2 = 1550.
    expect(
      referenceFor({ birthday: { month: 1, day: 1, year: 2022 }, activity: 'mid' }, TODAY).kcal,
    ).toBe(1550);
    // 1 to under 4 years, PAL 1,4: (1100 + 1200) / 2 = 1150.
    expect(
      referenceFor({ birthday: { month: 1, day: 1, year: 2024 }, activity: 'low' }, TODAY).kcal,
    ).toBe(1150);
  });

  it('puts a child born 2022 into the group 4 to under 7 years, without fibre', () => {
    const reference = referenceFor({ birthday: { month: 3, day: 3, year: 2022 }, sex: 'f' }, TODAY);
    expect(reference.kcal).toBe(1300);
    expect(reference.sodiumMg).toBe(500);
    expect(reference.fiberMinG).toBeUndefined();
    expect(reference.fatMaxPct).toBe(35);
  });

  it('counts the birthday: the age is one less before it', () => {
    const born = { month: 12, day: 3, year: 2022 };
    // On 2026-12-02 the child is 3, in the group 1 to under 4 years.
    expect(referenceFor({ birthday: born, sex: 'm' }, TODAY).sodiumMg).toBe(400);
    expect(referenceFor({ birthday: born, sex: 'm' }, '2026-12-03').sodiumMg).toBe(500);
  });

  it('takes the group 25 to under 51 years without a birth year', () => {
    const noYear = referenceFor({ birthday: { month: 5, day: 5 }, sex: 'f' }, TODAY);
    expect(noYear.kcal).toBe(1800);
    expect(noYear).toEqual(referenceFor({ sex: 'f' }, TODAY));
  });

  it('falls back to PAL 1,6 where 1 to under 4 years has no PAL 1,8', () => {
    const toddler = { birthday: { month: 1, day: 1, year: 2025 }, sex: 'f' as const };
    expect(referenceFor({ ...toddler, activity: 'high' }, TODAY).kcal).toBe(1200);
    expect(referenceFor({ ...toddler, activity: 'mid' }, TODAY).kcal).toBe(1200);
  });

  it('reads the oldest group and the fat limits of the teenagers', () => {
    const old = referenceFor(
      { birthday: { month: 1, day: 1, year: 1950 }, sex: 'm', activity: 'low' },
      TODAY,
    );
    expect(old.kcal).toBe(2100);
    const teenager = referenceFor({ birthday: { month: 1, day: 1, year: 2010 }, sex: 'm' }, TODAY);
    expect(teenager.kcal).toBe(2600);
    expect(teenager.fatMaxPct).toBe(30);
    expect(teenager.fiberMinG).toBeUndefined();
  });
});

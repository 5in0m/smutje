// Tests the person factor, the display rounding and exact division (ADR-008, ADR-010).
import { describe, expect, it } from 'vitest';
import { divideIngredients, personFactor, roundAmount, scaleIngredients } from './scale.ts';
import type { Ingredient } from './schema.ts';
import { defaultSettings } from './settings.ts';
import type { UnitCode } from './units.ts';

const { scaling } = defaultSettings;

describe('personFactor', () => {
  it.each([
    [1, 1],
    [2, 2],
    [5, 5],
    [6, 5.8],
    [8, 7.4],
    [10, 9],
    [12, 10.6],
  ])('%i persons give factor %f', (persons, expected) => {
    expect(personFactor(persons, scaling)).toBeCloseTo(expected, 10);
  });

  it.each([0, 2.5, 101])('rejects %f persons', (persons) => {
    expect(() => personFactor(persons, scaling)).toThrow(RangeError);
  });
});

describe('scaleIngredients', () => {
  it.each<[number, UnitCode, number, number]>([
    [62.5, 'g', 2, 125],
    [62.5, 'g', 6, 360],
    [50, 'g', 3, 150],
    [50, 'g', 4, 200],
    [1.75, 'g', 2, 4],
    [37.5, 'ml', 8, 280],
    [0.25, 'l', 2, 0.5],
    [0.3, 'kg', 5, 1.5],
    [0.25, 'stueck', 2, 0.5],
    [0.25, 'stueck', 6, 1.5],
    [0.5, 'el', 3, 1.5],
    [0.125, 'tl', 2, 0.25],
    [0.05, 'prise', 2, 0.25],
  ])('%f %s for %i persons shows %f', (amount, unit, persons, expected) => {
    const [scaled] = scaleIngredients(
      [{ amount, unit, name: 'x' }],
      personFactor(persons, scaling),
    );
    expect(scaled?.amount).toBe(expected);
  });

  it('rounds the range ends as well', () => {
    const [scaled] = scaleIngredients(
      [{ amount: 0.5, amountMax: 0.75, unit: 'stueck', name: 'x' }],
      2,
    );
    expect(scaled).toMatchObject({ amount: 1, amountMax: 1.5 });
  });

  it('leaves ingredients without an amount unchanged', () => {
    const salt: Ingredient = { name: 'Salz', note: 'nach Geschmack' };
    expect(scaleIngredients([salt], 3)).toEqual([salt]);
  });

  it('changes nothing for factor 1, not even 1.75 g', () => {
    const list: Ingredient[] = [{ amount: 1.75, unit: 'g', name: 'x' }];
    expect(scaleIngredients(list, 1)).toEqual(list);
  });

  it('multiplies a fixed amount linearly', () => {
    expect(scaleIngredients([{ amount: 200, unit: 'g', name: 'x' }], 2)[0]?.amount).toBe(400);
  });

  it.each([0, -1, 101, Infinity])('rejects factor %f', (factor) => {
    expect(() => scaleIngredients([], factor)).toThrow(RangeError);
  });

  it('is repeatable and does not change its input', () => {
    const list: Ingredient[] = [{ amount: 62.5, unit: 'g', name: 'x' }];
    expect(scaleIngredients(list, 2)).toEqual(scaleIngredients(list, 2));
    expect(list[0]?.amount).toBe(62.5);
  });
});

describe('roundAmount', () => {
  it('never goes below 0.25 for count units and unitless amounts', () => {
    expect(roundAmount(0.05, 'prise')).toBe(0.25);
    expect(roundAmount(0.01, undefined)).toBe(0.25);
  });

  it('does not round 1.125 kg wrongly (step 0.05)', () => {
    expect(roundAmount(1.125, 'kg')).toBe(1.15);
  });
});

describe('divideIngredients', () => {
  it('divides exactly, without rounding', () => {
    expect(divideIngredients([{ amount: 250, unit: 'g', name: 'x' }], 4)[0]?.amount).toBe(62.5);
    expect(divideIngredients([{ amount: 2, unit: 'stueck', name: 'x' }], 4)[0]?.amount).toBe(0.5);
    expect(divideIngredients([{ amount: 1, unit: 'stueck', name: 'x' }], 3)[0]?.amount).toBe(1 / 3);
  });

  it('divides the range end and leaves a missing amount alone', () => {
    const [ranged, none] = divideIngredients(
      [{ amount: 2, amountMax: 4, name: 'x' }, { name: 'Salz' }],
      2,
    );
    expect(ranged).toMatchObject({ amount: 1, amountMax: 2 });
    expect(none).toEqual({ name: 'Salz' });
  });

  it.each([0, 2.5, 101])('rejects divisor %f', (divisor) => {
    expect(() => divideIngredients([], divisor)).toThrow(RangeError);
  });
});

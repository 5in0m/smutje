// Tests for the form of own nutrients (M16, ADR-065).
import { describe, expect, it } from 'vitest';
import { formToNutrients, nutrientsToForm, type NutrientsForm } from './nutrients-form.ts';

const filled = (value: string): NutrientsForm => ({
  kcal: value,
  protein: value,
  fat: value,
  satFat: value,
  carbs: value,
  sugar: value,
  fiber: value,
  salt: value,
});

describe('formToNutrients', () => {
  it('gives undefined for an empty form', () => {
    expect(formToNutrients(filled(''))).toEqual({ ok: true, value: undefined });
    expect(formToNutrients(filled('  '))).toEqual({ ok: true, value: undefined });
  });
  it('reads a comma as decimal sign', () => {
    const result = formToNutrients(filled('1,5'));
    expect(result.ok && result.value?.kcal).toBe(1.5);
    expect(result.ok && result.value?.salt).toBe(1.5);
  });
  it('names a missing value partial', () => {
    expect(formToNutrients({ ...filled('1'), fat: '' })).toEqual({ ok: false, error: 'partial' });
  });
  it('names a value out of range or not a number range', () => {
    expect(formToNutrients({ ...filled('1'), fat: '120' })).toEqual({ ok: false, error: 'range' });
    expect(formToNutrients({ ...filled('1'), kcal: '901' })).toEqual({ ok: false, error: 'range' });
    expect(formToNutrients({ ...filled('1'), sugar: '-1' })).toEqual({ ok: false, error: 'range' });
    expect(formToNutrients({ ...filled('1'), salt: 'viel' })).toEqual({
      ok: false,
      error: 'range',
    });
  });
  it('takes kcal up to 900', () => {
    expect(formToNutrients({ ...filled('1'), kcal: '900' }).ok).toBe(true);
  });
});

describe('nutrientsToForm', () => {
  it('is empty without values and round-trips with a comma', () => {
    expect(nutrientsToForm()).toEqual(filled(''));
    const n = {
      kcal: 25,
      protein: 1.7,
      fat: 0.1,
      satFat: 0,
      carbs: 3.7,
      sugar: 2.6,
      fiber: 1.5,
      salt: 0.1,
    };
    const form = nutrientsToForm(n);
    expect(form.protein).toBe('1,7');
    expect(formToNutrients(form)).toEqual({ ok: true, value: n });
  });
});

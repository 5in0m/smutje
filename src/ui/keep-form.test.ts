// Tests the form of „Darf nie leer sein“: empty, number with unit, number without unit, comma, location, choice of units (V11).
import { describe, expect, it } from 'vitest';
import type { Food, Product } from '../domain/model/schema.ts';
import { UNIT_CODES } from '../domain/model/units.ts';
import { formToKeep, keepToForm, unitChoices, withKeep, type KeepForm } from './keep-form.ts';

const milk: Food = {
  id: 'milch',
  name: 'Milch',
  synonyms: [],
  aisle: 'kuehlregal',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegetarian',
};
const off: KeepForm = { neverEmpty: false, min: '', unit: '', locationId: '' };
const on = (extra: Partial<KeepForm>): KeepForm => ({ ...off, neverEmpty: true, ...extra });

describe('keepToForm', () => {
  it('reads a food without the feature as switched off', () => {
    expect(keepToForm(milk)).toEqual(off);
  });

  it('reads „nie leer“ without a minimum, with a minimum (comma) and with a location', () => {
    expect(keepToForm({ keep: {} })).toEqual(on({}));
    expect(keepToForm({ keep: { min: 1.5, unit: 'l' } })).toEqual(on({ min: '1,5', unit: 'l' }));
    expect(keepToForm({ locationId: 'tiefkuehler' }).locationId).toBe('tiefkuehler');
  });
});

describe('formToKeep', () => {
  it('leaves `keep` out without the switch, whatever else is typed', () => {
    expect(formToKeep({ ...off, min: '2', unit: 'packung' })).toEqual({
      ok: true,
      keep: undefined,
    });
  });

  it('gives only „nie leer“ for an empty minimum', () => {
    expect(formToKeep(on({}))).toEqual({ ok: true, keep: {} });
    expect(formToKeep(on({ min: '  ', unit: 'g' }))).toEqual({ ok: true, keep: {} });
  });

  it('takes a number with a unit, a comma counts as a decimal point', () => {
    expect(formToKeep(on({ min: '2', unit: 'packung' }))).toEqual({
      ok: true,
      keep: { min: 2, unit: 'packung' },
    });
    expect(formToKeep(on({ min: '1,5', unit: 'l' }))).toEqual({
      ok: true,
      keep: { min: 1.5, unit: 'l' },
    });
  });

  it('refuses a number without a unit', () => {
    expect(formToKeep(on({ min: '2' }))).toEqual({ ok: false, finding: 'needUnit' });
  });

  it('refuses text, zero, negative and too large numbers', () => {
    for (const min of ['viel', '0', '-1', '1001']) {
      expect(formToKeep(on({ min, unit: 'g' }))).toEqual({ ok: false, finding: 'badMin' });
    }
  });
});

describe('withKeep', () => {
  it('sets `keep` and `locationId`, and removes them again', () => {
    const set = withKeep(milk, on({ min: '2', unit: 'packung', locationId: 'tiefkuehler' }));
    expect(set).toEqual({
      ok: true,
      food: { ...milk, keep: { min: 2, unit: 'packung' }, locationId: 'tiefkuehler' },
    });
    if (!set.ok) throw new Error('expected a food');
    expect(withKeep(set.food, off)).toEqual({ ok: true, food: milk });
  });

  it('passes the finding on and leaves the food alone', () => {
    expect(withKeep(milk, on({ min: '2' }))).toEqual({ ok: false, finding: 'needUnit' });
  });
});

describe('unitChoices', () => {
  const product = (id: string, foodId: string, packUnit?: Product['packUnit']): Product => ({
    id,
    name: id,
    foodId,
    eans: [],
    prices: [],
    ...(packUnit === undefined ? {} : { packUnit }),
  });

  it('lists the count units of the products of the food first, then every unit once', () => {
    const choices = unitChoices(
      [product('a', 'milch', 'flasche'), product('b', 'milch'), product('c', 'butter', 'dose')],
      'milch',
    );
    expect(choices.slice(0, 2)).toEqual(['flasche', 'packung']);
    expect(choices).toHaveLength(UNIT_CODES.length);
    expect(new Set(choices).size).toBe(choices.length);
  });

  it('lists all units when the food has no product', () => {
    expect(unitChoices([], 'milch')).toEqual([...UNIT_CODES]);
  });
});

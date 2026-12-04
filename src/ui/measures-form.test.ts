// Tests the form of the measures: comma, empty, out of range, one unit, placeholders from the defaults (K7, ADR-057).
import { describe, expect, it } from 'vitest';
import type { Food } from '../domain/model/schema.ts';
import {
  formToMeasures,
  measurePlaceholders,
  measuresToForm,
  withMeasures,
  type MeasuresForm,
} from './measures-form.ts';

const empty: MeasuresForm = { gPerMl: '', stueck: '', zehe: '', bund: '', scheibe: '' };
const food: Food = {
  id: 'zwiebel',
  name: 'Zwiebel',
  synonyms: [],
  aisle: 'obst',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
};

describe('measuresToForm', () => {
  it('is empty for a food without own values and shows own values with a comma', () => {
    expect(measuresToForm(food)).toEqual(empty);
    expect(measuresToForm({ measures: { gPerMl: 1.03, gPerUnit: { zehe: 4 } } })).toEqual({
      ...empty,
      gPerMl: '1,03',
      zehe: '4',
    });
  });
});

describe('formToMeasures', () => {
  it('reads a comma and a point', () => {
    expect(formToMeasures({ ...empty, gPerMl: '1,03' })).toEqual({
      ok: true,
      measures: { gPerMl: 1.03 },
    });
    expect(formToMeasures({ ...empty, gPerMl: '1.03' })).toEqual({
      ok: true,
      measures: { gPerMl: 1.03 },
    });
  });

  it('gives `undefined` when everything is empty', () => {
    expect(formToMeasures(empty)).toEqual({ ok: true, measures: undefined });
    expect(formToMeasures({ ...empty, stueck: '  ' })).toEqual({ ok: true, measures: undefined });
  });

  it('keeps one unit alone', () => {
    expect(formToMeasures({ ...empty, stueck: '80' })).toEqual({
      ok: true,
      measures: { gPerUnit: { stueck: 80 } },
    });
  });

  it('names the field that is out of range or not a number', () => {
    expect(formToMeasures({ ...empty, gPerMl: '0' })).toEqual({ ok: false, field: 'gPerMl' });
    expect(formToMeasures({ ...empty, gPerMl: '3,5' })).toEqual({ ok: false, field: 'gPerMl' });
    expect(formToMeasures({ ...empty, stueck: '1', bund: '6000' })).toEqual({
      ok: false,
      field: 'bund',
    });
    expect(formToMeasures({ ...empty, scheibe: 'viel' })).toEqual({ ok: false, field: 'scheibe' });
  });
});

describe('measurePlaceholders', () => {
  it('shows the default of the food', () => {
    expect(measurePlaceholders(food).stueck).toBe('80');
    expect(measurePlaceholders({ id: 'milch', aisle: 'kuehlregal' }).gPerMl).toBe('1,03');
    expect(measurePlaceholders({ id: 'knoblauch', aisle: 'obst' })).toMatchObject({
      zehe: '4',
      stueck: '50',
    });
  });

  it('shows 1 for a drink without a value and nothing for a food without a default', () => {
    expect(measurePlaceholders({ id: 'cola', aisle: 'getraenke' }).gPerMl).toBe('1');
    expect(measurePlaceholders({ id: 'kuchenform', aisle: 'sonstiges' })).toEqual(empty);
  });
});

describe('withMeasures', () => {
  it('sets and removes `measures`', () => {
    const set = withMeasures(food, { ...empty, stueck: '120' });
    expect(set).toEqual({ ok: true, food: { ...food, measures: { gPerUnit: { stueck: 120 } } } });
    const cleared = withMeasures({ ...food, measures: { gPerMl: 1 } }, empty);
    expect(cleared).toEqual({ ok: true, food });
  });
});

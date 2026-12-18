// Tests measuresOf and the start values of the measures (P38, ADR-057).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from './catalog.de.ts';
import { MEASURE_DEFAULTS, measuresOf } from './measures.ts';

describe('measuresOf K11', () => {
  it('gives garlic its bare unit, buying unit and piece name', () => {
    expect(measuresOf({ id: 'knoblauch', aisle: 'gemuese' })).toMatchObject({
      bare: 'zehe',
      buy: 'stueck',
      piece: { one: 'Knolle', many: 'Knollen' },
    });
  });
});

describe('measuresOf K10', () => {
  it('knows sprigs of thyme and passes own bare through', () => {
    expect(measuresOf({ id: 'thymian', aisle: 'kraeuter' }).gPerUnit).toEqual({
      bund: 20,
      zweig: 0.5,
    });
    expect(
      measuresOf({ id: 'knoblauch', aisle: 'gemuese', measures: { bare: 'zweig' } }).bare,
    ).toBe('zweig');
  });
});

describe('measuresOf', () => {
  it('has no measures without a food', () => {
    expect(measuresOf(undefined)).toEqual({});
  });

  it('takes the default of the catalog food', () => {
    expect(measuresOf({ id: 'zwiebel', aisle: 'gemuese' })).toEqual({ gPerUnit: { stueck: 80 } });
  });

  it('lets the own value win per unit', () => {
    expect(
      measuresOf({ id: 'knoblauch', aisle: 'gemuese', measures: { gPerUnit: { zehe: 5 } } }),
    ).toEqual({
      gPerUnit: { zehe: 5, stueck: 50 },
      bare: 'zehe',
      buy: 'stueck',
      piece: { one: 'Knolle', many: 'Knollen' },
    });
  });

  it('weighs drinks 1 g per ml without an own value', () => {
    expect(measuresOf({ id: 'erfundene-limo', aisle: 'getraenke' })).toEqual({ gPerMl: 1 });
    expect(
      measuresOf({ id: 'erfundene-limo', aisle: 'getraenke', measures: { gPerMl: 1.1 } }),
    ).toEqual({
      gPerMl: 1.1,
    });
  });

  it('has nothing for an unknown food outside drinks', () => {
    expect(measuresOf({ id: 'erfunden', aisle: 'sonstiges' })).toEqual({});
  });

  it('names only foods of the catalog', () => {
    const ids = new Set(foodCatalog.map((food) => food.id));
    for (const id of Object.keys(MEASURE_DEFAULTS)) expect(ids.has(id), id).toBe(true);
  });

  it('has 140 to 185 entries, each with at least one value', () => {
    const entries = Object.entries(MEASURE_DEFAULTS);
    expect(entries.length).toBeGreaterThanOrEqual(140);
    expect(entries.length).toBeLessThanOrEqual(185);
    for (const [id, measures] of entries) {
      const units = Object.keys(measures.gPerUnit ?? {}).length;
      expect(measures.gPerMl !== undefined || units > 0, id).toBe(true);
    }
  });

  it('keeps every value in a plausible range', () => {
    for (const [id, measures] of Object.entries(MEASURE_DEFAULTS)) {
      if (measures.gPerMl !== undefined) {
        expect(measures.gPerMl, id).toBeGreaterThanOrEqual(0.2);
        expect(measures.gPerMl, id).toBeLessThanOrEqual(2);
      }
      for (const grams of Object.values(measures.gPerUnit ?? {})) {
        expect(grams, id).toBeGreaterThanOrEqual(0.1);
        expect(grams, id).toBeLessThanOrEqual(3000);
      }
    }
  });

  it('has sensible anchor values', () => {
    expect(MEASURE_DEFAULTS.knoblauch?.gPerUnit?.zehe).toBeGreaterThanOrEqual(3);
    expect(MEASURE_DEFAULTS.knoblauch?.gPerUnit?.zehe).toBeLessThanOrEqual(8);
    expect(MEASURE_DEFAULTS.milch?.gPerMl).toBeGreaterThanOrEqual(1);
    expect(MEASURE_DEFAULTS.milch?.gPerMl).toBeLessThanOrEqual(1.05);
  });
});

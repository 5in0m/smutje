// Tests planning a stocktake of one location with fixed data: ticked, changed and dropped items (a former staple too, V10), new lines without a purchase (ADR-012, ADR-026, ADR-028).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../foods/catalog.de.ts';
import type { BasketLine } from './basket.ts';
import type { PantryItem } from './schema.ts';
import { defaultSettings } from './settings.ts';
import { planStocktake } from './stocktake.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-11-24T09:00:00.000Z';

const butter: PantryItem = {
  id: id(1),
  name: 'Butter',
  amount: 250,
  unit: 'g',
  locationId: 'kuehlschrank',
};
const milk: PantryItem = { id: id(2), name: 'Milch', locationId: 'kuehlschrank' };
// Before V10 „Immer da“; since then it drops out like any unticked item (ADR-053).
const mustard: PantryItem = { id: id(3), name: 'Senf', locationId: 'kuehlschrank', staple: true };
const rice: PantryItem = { id: id(4), name: 'Reis', locationId: 'vorratsschrank' };
const current = [butter, milk, mustard, rice];

const newLine: BasketLine = {
  eventId: id(10),
  newProduct: { code: '4006381333931' },
  name: '4006381333931',
  at: AT,
};

const plan = (extra: Partial<Parameters<typeof planStocktake>[0]> = {}) =>
  planStocktake({
    locationId: 'kuehlschrank',
    current,
    kept: [{ id: butter.id, amount: 125, unit: 'g' }],
    added: [newLine],
    products: [],
    foods: foodCatalog,
    settings: defaultSettings,
    newProductIds: new Map([[id(10), id(11)]]),
    ...extra,
  });

describe('planStocktake', () => {
  it('updates the ticked item, drops the unticked ones (a former staple too), keeps other locations', () => {
    const result = plan();
    expect(result.update).toEqual([{ ...butter, amount: 125 }]);
    expect(result.remove).toEqual([milk, mustard]);
    expect(result.create).toEqual([
      {
        name: '4006381333931',
        productId: id(11),
        amount: 1,
        unit: 'packung',
        locationId: 'kuehlschrank',
      },
    ]);
    expect(result.products).toEqual([
      { id: id(11), name: '4006381333931', eans: ['4006381333931'], prices: [] },
    ]);
  });

  it('leaves a ticked item without a change alone', () => {
    const result = plan({
      kept: [{ id: butter.id }, { id: milk.id }],
      added: [],
    });
    expect(result).toMatchObject({ update: [], remove: [mustard], create: [], products: [] });
  });

  it('changes the date of a ticked item and ignores ticks of another location', () => {
    const result = plan({
      kept: [
        { id: butter.id, bestBefore: '2026-12-01' },
        { id: milk.id },
        { id: rice.id, amount: 9 },
      ],
      added: [],
    });
    expect(result.update).toEqual([{ ...butter, bestBefore: '2026-12-01' }]);
    expect(result.remove).toEqual([mustard]);
  });

  it('puts a new line into this location even when it names another', () => {
    const result = plan({ added: [{ ...newLine, locationId: 'vorratsschrank' }] });
    expect(result.create.map((item) => item.locationId)).toEqual(['kuehlschrank']);
  });

  it('gives a new product and its stock the food of the line, as at stock-in (X9)', () => {
    const result = plan({ added: [{ ...newLine, foodId: 'milch' }] });
    expect(result.products[0]?.foodId).toBe('milch');
    expect(result.create[0]?.foodId).toBe('milch');
  });
});

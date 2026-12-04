// Tests planning a stock-in with fixed data: packs and price, new products from unknown codes, idempotency, location from the aisle, packs without fill (ADR-012, ADR-026, ADR-048).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../foods/catalog.de.ts';
import type { Product } from './schema.ts';
import { defaultSettings } from './settings.ts';
import type { BasketLine } from './basket.ts';
import { planStockIn } from './stock-in.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = '2026-11-21';
const AT = '2026-11-21T09:00:00.000Z';

const noodles: Product = {
  id: id(50),
  name: 'Spaghetti',
  foodId: 'nudeln',
  eans: ['4006381333931'],
  pack: { amount: 500, unit: 'g' },
  prices: [{ at: '2026-11-01T10:00:00.000Z', by: id(99), cents: 199 }],
};

const line = (n: number, extra: Partial<BasketLine> = {}): BasketLine => ({
  eventId: id(n),
  name: 'Zeile',
  at: AT,
  ...extra,
});

const plan = (
  lines: BasketLine[],
  extra: { existing?: string[]; newIds?: [string, string][]; products?: Product[] } = {},
) =>
  planStockIn({
    lines,
    origin: 'stock-in',
    products: extra.products ?? [noodles],
    foods: foodCatalog,
    settings: defaultSettings,
    today: TODAY,
    existingPurchaseIds: new Set(extra.existing ?? []),
    newProductIds: new Map(extra.newIds ?? []),
  });

describe('planStockIn', () => {
  it('gives a new product the food of its line, and none without one (V14)', () => {
    const code = '4001234567890';
    const withFood = plan([
      line(1, { code, name: 'Milch', foodId: 'milch', newProduct: { code } }),
    ]);
    expect(withFood.products[0]?.foodId).toBe('milch');
    const without = plan([line(1, { code, name: 'Milch', newProduct: { code } })]);
    expect(without.products[0]).not.toHaveProperty('foodId');
  });

  it('books a known product in packs with price, date and origin', () => {
    const result = plan([line(1, { productId: noodles.id, name: 'Spaghetti', packs: 2 })]);
    expect(result.products).toEqual([]);
    expect(result.purchases).toEqual([
      {
        id: id(1),
        date: TODAY,
        name: 'Spaghetti',
        foodId: 'nudeln',
        productId: noodles.id,
        amount: 1000,
        unit: 'g',
        packs: 2,
        totalCents: 398,
        origin: 'stock-in',
      },
    ]);
    expect(result.pantryItems).toEqual([
      {
        name: 'Spaghetti',
        foodId: 'nudeln',
        productId: noodles.id,
        amount: 1000,
        unit: 'g',
        locationId: 'vorratsschrank',
      },
    ]);
  });

  it('finds a known product by its code alone', () => {
    const result = plan([line(1, { code: '4006381333931' })]);
    expect(result.pantryItems[0]?.productId).toBe(noodles.id);
    expect(result.purchases[0]?.amount).toBe(500);
  });

  it('makes one new product from an unknown code, named after the code', () => {
    const code = '4006381333931';
    const result = plan([line(1, { code, name: code, newProduct: { code } })], {
      products: [],
      newIds: [[id(1), id(70)]],
    });
    expect(result.products).toEqual([{ id: id(70), name: code, eans: [code], prices: [] }]);
    expect(result.purchases[0]).toEqual({
      id: id(1),
      date: TODAY,
      name: code,
      productId: id(70),
      amount: 1,
      unit: 'packung',
      packs: 1,
      origin: 'stock-in',
    });
    // A product without fill counts its stock in packs (ADR-048).
    expect(result.pantryItems[0]).toEqual({
      name: code,
      productId: id(70),
      amount: 1,
      unit: 'packung',
      locationId: 'vorratsschrank',
    });
  });

  it('books a known product without fill in packs of its count unit', () => {
    const chips: Product = {
      id: id(51),
      name: 'Testchips',
      eans: ['96385074'],
      packUnit: 'tuete',
      prices: [],
    };
    const result = plan([line(1, { code: '96385074', packs: 3 })], { products: [chips] });
    expect(result.pantryItems[0]).toMatchObject({
      productId: chips.id,
      amount: 3,
      unit: 'packung',
    });
    expect(result.purchases[0]).toMatchObject({ amount: 3, unit: 'packung', packs: 3 });
  });

  it('makes one product for two lines with the same new code', () => {
    const code = '96385074';
    const result = plan(
      [
        line(1, { code, name: 'Tee', newProduct: { code, name: 'Tee' } }),
        line(2, { code, name: code, newProduct: { code } }),
      ],
      {
        products: [],
        newIds: [
          [id(1), id(70)],
          [id(2), id(71)],
        ],
      },
    );
    expect(result.products).toEqual([{ id: id(70), name: 'Tee', eans: [code], prices: [] }]);
    expect(result.pantryItems.map((item) => item.productId)).toEqual([id(70), id(70)]);
  });

  it('takes the existing product when a new code is already known', () => {
    const code = '4006381333931';
    const result = plan([line(1, { code, newProduct: { code } })], { newIds: [[id(1), id(70)]] });
    expect(result.products).toEqual([]);
    expect(result.pantryItems[0]?.productId).toBe(noodles.id);
  });

  it('gives the code of an addCode line to the chosen product (V5)', () => {
    const code = '96385074';
    const result = plan([line(1, { code, productId: noodles.id, addCode: true })]);
    expect(result.products).toEqual([]);
    expect(result.changed).toEqual([{ ...noodles, eans: ['4006381333931', code] }]);
    expect(result.codeTaken).toEqual([]);
    expect(result.pantryItems[0]?.productId).toBe(noodles.id);
  });

  it('books an addCode line without the code when another product has it (V5)', () => {
    const penne: Product = { id: id(51), name: 'Penne', eans: ['96385074'], prices: [] };
    const result = plan([line(1, { code: '96385074', productId: noodles.id, addCode: true })], {
      products: [noodles, penne],
    });
    expect(result.changed).toEqual([]);
    expect(result.codeTaken).toEqual([id(1)]);
    expect(result.purchases[0]?.productId).toBe(noodles.id);
  });

  it('changes nothing for an addCode line whose product has the code already (V5)', () => {
    const code = '4006381333931';
    const result = plan([line(1, { code, productId: noodles.id, addCode: true })]);
    expect(result.changed).toEqual([]);
    expect(result.codeTaken).toEqual([]);
  });

  it('drops a line whose purchase already exists', () => {
    const result = plan([line(1, { productId: noodles.id }), line(2, { productId: noodles.id })], {
      existing: [id(1)],
    });
    expect(result.purchases.map((purchase) => purchase.id)).toEqual([id(2)]);
    expect(result.pantryItems).toHaveLength(1);
  });

  it('suggests the fridge for butter without a location and keeps a chosen one', () => {
    const result = plan([
      line(1, {
        name: 'Butter',
        foodId: 'butter',
        amount: 250,
        unit: 'g',
        bestBefore: '2026-12-01',
      }),
      line(2, { name: 'Butter', foodId: 'butter', locationId: 'tiefkuehler' }),
    ]);
    expect(result.pantryItems[0]).toEqual({
      name: 'Butter',
      foodId: 'butter',
      amount: 250,
      unit: 'g',
      locationId: 'kuehlschrank',
      bestBefore: '2026-12-01',
    });
    expect(result.pantryItems[1]?.locationId).toBe('tiefkuehler');
    expect(result.purchases[1]).toMatchObject({ amount: 1, origin: 'stock-in' });
    expect(result.purchases[1]?.unit).toBeUndefined();
  });

  it('makes a new product with pack unit and fill and books packs × fill', () => {
    const code = '4012345678901';
    const result = plan([
      line(1, {
        code,
        name: code,
        packs: 2,
        newProduct: { code, name: 'Wein', packUnit: 'flasche', pack: { amount: 750, unit: 'ml' } },
      }),
    ]);
    expect(result.products[0]).toMatchObject({
      packUnit: 'flasche',
      pack: { amount: 750, unit: 'ml' },
    });
    expect(result.pantryItems[0]).toMatchObject({ amount: 1500, unit: 'ml' });
  });
});

// Tests pack unit and fill: stock view, base price, restating counted stock, large units, amounts in the fill (ADR-048).
import { describe, expect, it } from 'vitest';
import {
  basePrice,
  inFill,
  isCountOnly,
  itemInFill,
  largeUnit,
  packUnitOf,
  productForUnit,
  restateToFill,
  stockView,
} from './package.ts';
import type { PantryItem, Product } from './schema.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = '2026-11-12T10:00:00.000Z';
const price = (cents: number): Product['prices'] => [{ at, by: ID(900), cents }];

const fill = { amount: 750, unit: 'ml' } as const;
const wine: Product = {
  id: ID(1),
  name: 'Testwein',
  eans: [],
  packUnit: 'flasche',
  pack: fill,
  prices: price(499),
};
const wineWithoutFill: Product = {
  id: wine.id,
  name: wine.name,
  eans: [],
  packUnit: 'flasche',
  prices: [],
};
const chips: Product = { id: ID(2), name: 'Testchips', eans: [], packUnit: 'tuete', prices: [] };

const item = (n: number, over: Partial<PantryItem>): PantryItem => ({
  id: ID(100 + n),
  name: 'Testwein',
  locationId: 'kueche',
  staple: false,
  productId: wine.id,
  ...over,
});

describe('packUnitOf', () => {
  it('reads a missing pack unit as packung', () => {
    expect(packUnitOf({})).toBe('packung');
    expect(packUnitOf(wine)).toBe('flasche');
  });
});

describe('stockView', () => {
  it('counts whole packs and the open rest in the unit of the item', () => {
    expect(stockView({ amount: 1500, unit: 'ml' }, wine)).toEqual({
      kind: 'fill',
      packs: 2,
      open: 0,
      unit: 'ml',
      fill,
    });
    expect(stockView({ amount: 1050, unit: 'ml' }, wine)).toMatchObject({ packs: 1, open: 300 });
    expect(stockView({ amount: 1.05, unit: 'l' }, wine)).toMatchObject({
      packs: 1,
      open: 0.3,
      unit: 'l',
    });
    expect(stockView({ amount: 300, unit: 'ml' }, wine)).toMatchObject({ packs: 0, open: 300 });
  });

  it('counts stock of a product without fill in its count unit', () => {
    expect(stockView({ amount: 3, unit: 'flasche' }, wineWithoutFill)).toEqual({
      kind: 'count',
      packs: 3,
    });
    expect(stockView({ amount: 3, unit: 'packung' }, chips)).toEqual({ kind: 'count', packs: 3 });
    expect(stockView({ amount: 3, unit: 'flasche' }, chips)).toBeUndefined();
  });

  it('gives nothing for another family, no amount or no product', () => {
    expect(stockView({ amount: 200, unit: 'g' }, wine)).toBeUndefined();
    expect(stockView({}, wine)).toBeUndefined();
    expect(stockView({ amount: 1, unit: 'ml' }, undefined)).toBeUndefined();
  });
});

describe('basePrice', () => {
  it('gives cents per l, per kg or per count unit, rounded', () => {
    expect(basePrice(wine)).toEqual({ cents: 665, per: 'l' });
    expect(basePrice({ ...chips, pack: { amount: 500, unit: 'g' }, prices: price(199) })).toEqual({
      cents: 398,
      per: 'kg',
    });
    expect(
      basePrice({ ...chips, pack: { amount: 10, unit: 'stueck' }, prices: price(279) }),
    ).toEqual({ cents: 28, per: 'stueck' });
  });

  it('gives nothing without price or without fill', () => {
    expect(basePrice({ ...wine, prices: [] })).toBeUndefined();
    expect(basePrice(wineWithoutFill)).toBeUndefined();
  });
});

describe('itemInFill', () => {
  const oil: Product = {
    id: ID(11),
    name: 'Testöl',
    foodId: 'olivenoel',
    eans: [],
    packUnit: 'flasche',
    pack: { amount: 500, unit: 'ml' },
    prices: [],
  };
  const oilItem = (over: Partial<PantryItem>): PantryItem =>
    item(1, { name: 'Olivenöl', productId: oil.id, ...over });

  it('restates a count in packs into the fill', () => {
    expect(itemInFill(oilItem({ amount: 1, unit: 'flasche' }), oil)).toEqual(
      oilItem({ amount: 500, unit: 'ml' }),
    );
    expect(itemInFill(oilItem({ amount: 2, unit: 'packung' }), oil)).toEqual(
      oilItem({ amount: 1000, unit: 'ml' }),
    );
    expect(itemInFill(oilItem({ amount: 1.5, unit: 'flasche' }), oil)).toEqual(
      oilItem({ amount: 750, unit: 'ml' }),
    );
  });

  it('returns the same object when nothing is to restate', () => {
    const same = [
      oilItem({ amount: 300, unit: 'ml' }),
      oilItem({ unit: 'flasche' }),
      oilItem({ amount: 1 }),
      oilItem({ amount: 1, unit: 'flasche', leftover: { recipeId: ID(50), portions: 2 } }),
      oilItem({ amount: 1, unit: 'flasche', productId: ID(99) }),
    ];
    for (const one of same) expect(itemInFill(one, oil)).toBe(one);
    const bottle = oilItem({ amount: 1, unit: 'flasche' });
    expect(itemInFill(bottle, { ...oil, pack: undefined })).toBe(bottle);
    expect(itemInFill(bottle, undefined)).toBe(bottle);
  });

  it('restates only the count unit of the product or packung', () => {
    const net: Product = { ...oil, packUnit: 'netz', pack: { amount: 500, unit: 'g' } };
    const three = oilItem({ amount: 3, unit: 'stueck' });
    expect(itemInFill(three, net)).toBe(three);
    const box: Product = { ...oil, packUnit: 'karton', pack: { amount: 10, unit: 'stueck' } };
    expect(itemInFill(oilItem({ amount: 1, unit: 'packung' }), box)).toEqual(
      oilItem({ amount: 10, unit: 'stueck' }),
    );
    const six = oilItem({ amount: 6, unit: 'stueck' });
    expect(itemInFill(six, box)).toBe(six);
  });
});

describe('restateToFill', () => {
  it('restates a packung item of a product that is now counted in bottles', () => {
    expect(restateToFill([item(1, { amount: 1, unit: 'packung' })], wine)).toEqual([
      item(1, { amount: 750, unit: 'ml' }),
    ]);
  });

  it('restates only counted items of this product that are no leftover', () => {
    const items = [
      item(1, { amount: 3, unit: 'flasche' }),
      item(2, { amount: 500, unit: 'ml' }),
      item(3, { amount: 2, unit: 'flasche', productId: ID(9) }),
      item(4, { amount: 1, unit: 'flasche', leftover: { recipeId: ID(50), portions: 2 } }),
      item(5, { unit: 'flasche' }),
    ];
    expect(restateToFill(items, wine)).toEqual([item(1, { amount: 2250, unit: 'ml' })]);
  });

  it('restates nothing without fill', () => {
    expect(restateToFill([item(1, { amount: 3, unit: 'flasche' })], wineWithoutFill)).toEqual([]);
  });
});

describe('largeUnit', () => {
  it('shows kg and l from 1000, else the unit as is', () => {
    expect(largeUnit(1500, 'g')).toEqual({ amount: 1.5, unit: 'kg' });
    expect(largeUnit(999, 'ml')).toEqual({ amount: 999, unit: 'ml' });
    expect(largeUnit(1250, 'ml')).toEqual({ amount: 1.25, unit: 'l' });
    expect(largeUnit(3, 'stueck')).toEqual({ amount: 3, unit: 'stueck' });
  });
});

describe('inFill', () => {
  const ofFood = (p: Product): Product => ({ ...p, foodId: 'testwein' });
  const cheap = ofFood({
    ...wine,
    prices: [{ at: '2026-11-01T10:00:00.000Z', by: ID(900), cents: 399 }],
  });
  const big: Product = ofFood({
    ...wine,
    id: ID(3),
    name: 'Testwein groß',
    pack: { amount: 1000, unit: 'ml' },
    prices: [{ at: '2026-11-20T10:00:00.000Z', by: ID(900), cents: 599 }],
  });

  it('reads one bottle as the fill of the product', () => {
    expect(inFill({ foodId: 'testwein', amount: 1, unit: 'flasche' }, [cheap])).toEqual({
      amount: 750,
      unit: 'ml',
    });
  });

  it('takes the product with the newest price', () => {
    expect(inFill({ foodId: 'testwein', amount: 1, unit: 'flasche' }, [cheap, big])).toEqual({
      amount: 1000,
      unit: 'ml',
    });
    expect(productForUnit('testwein', 'flasche', [big, cheap])).toBe(big);
  });

  it('leaves mass, volume and units without a fitting product unchanged', () => {
    expect(inFill({ foodId: 'testwein', amount: 200, unit: 'ml' }, [cheap])).toEqual({
      amount: 200,
      unit: 'ml',
    });
    expect(inFill({ foodId: 'testwein', amount: 1, unit: 'stueck' }, [cheap])).toEqual({
      amount: 1,
      unit: 'stueck',
    });
    expect(inFill({ amount: 1, unit: 'flasche' }, [cheap])).toEqual({ amount: 1, unit: 'flasche' });
    expect(
      inFill({ foodId: 'testwein', amount: 1, unit: 'flasche' }, [ofFood(wineWithoutFill)]),
    ).toEqual({
      amount: 1,
      unit: 'flasche',
    });
  });

  it('never reads a count unit as itself', () => {
    const eggs = ofFood({ ...chips, packUnit: 'stueck', pack: { amount: 10, unit: 'stueck' } });
    expect(productForUnit('testwein', 'stueck', [eggs])).toBeUndefined();
  });
});

describe('isCountOnly', () => {
  const products = new Map([wineWithoutFill, chips].map((p) => [p.id, p]));
  it('is true for counted stock of a product without fill', () => {
    expect(isCountOnly(item(1, { amount: 3, unit: 'flasche' }), products)).toBe(true);
    expect(
      isCountOnly(item(2, { amount: 3, unit: 'packung', productId: chips.id }), products),
    ).toBe(true);
  });

  it('is false with a fill, another unit or no product', () => {
    expect(isCountOnly(item(1, { amount: 3, unit: 'flasche' }), new Map([[wine.id, wine]]))).toBe(
      false,
    );
    expect(isCountOnly(item(1, { amount: 300, unit: 'ml' }), products)).toBe(false);
    expect(isCountOnly(item(1, { amount: 3, unit: 'flasche', productId: ID(9) }), products)).toBe(
      false,
    );
  });
});

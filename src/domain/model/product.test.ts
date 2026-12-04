// Tests the pure product functions: packs, stock in packs, price trend and history, money format (ADR-012).
import { describe, expect, it } from 'vitest';
import {
  addPrice,
  currentPrice,
  formatCents,
  needsFood,
  packsFor,
  priceTrend,
  sortToAssign,
  sortToFill,
  stockInPacks,
  withFoodOfProduct,
} from './product.ts';
import type { PriceEntry, Product } from './schema.ts';

const BY = '00000000-0000-4000-8000-0000000000aa';
const price = (cents: number, day = 12): PriceEntry => ({
  at: `2026-11-${String(day).padStart(2, '0')}T10:00:00.000Z`,
  by: BY,
  cents,
});
const noodles = (prices: PriceEntry[] = []): Product => ({
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Spaghetti',
  eans: [],
  pack: { amount: 500, unit: 'g' },
  prices,
});

describe('packsFor', () => {
  it('rounds up to whole packs and gives the leftover in the unit of the need', () => {
    const g500 = { amount: 500, unit: 'g' } as const;
    expect(packsFor({ amount: 350, unit: 'g' }, g500)).toEqual({ packs: 1, leftover: 150 });
    expect(packsFor({ amount: 750, unit: 'g' }, g500)).toEqual({ packs: 2, leftover: 250 });
    expect(packsFor({ amount: 1, unit: 'kg' }, g500)).toEqual({ packs: 2, leftover: 0 });
    expect(packsFor({ amount: 250, unit: 'ml' }, { amount: 1, unit: 'l' })).toEqual({
      packs: 1,
      leftover: 750,
    });
    expect(packsFor({ amount: 2, unit: 'stueck' }, { amount: 6, unit: 'stueck' })).toEqual({
      packs: 1,
      leftover: 4,
    });
  });

  it('gives undefined for other count units, other families and without pack or unit', () => {
    expect(packsFor({ amount: 2, unit: 'zehe' }, { amount: 6, unit: 'stueck' })).toBeUndefined();
    expect(packsFor({ amount: 100, unit: 'g' }, { amount: 1, unit: 'l' })).toBeUndefined();
    expect(packsFor({ amount: 100, unit: 'g' }, undefined)).toBeUndefined();
    expect(packsFor({ amount: 100, unit: undefined }, { amount: 1, unit: 'kg' })).toBeUndefined();
  });

  it('does not add a pack for a rounding error', () => {
    expect(packsFor({ amount: 0.3, unit: 'kg' }, { amount: 100, unit: 'g' })).toEqual({
      packs: 3,
      leftover: 0,
    });
  });
});

describe('stockInPacks', () => {
  it('rounds down and keeps the rest', () => {
    expect(stockInPacks(1200, 'g', { amount: 500, unit: 'g' })).toEqual({ packs: 2, rest: 200 });
    expect(stockInPacks(1, 'kg', { amount: 500, unit: 'g' })).toEqual({ packs: 2, rest: 0 });
    expect(stockInPacks(300, 'g', { amount: 500, unit: 'g' })).toEqual({ packs: 0, rest: 300 });
    expect(stockInPacks(3, 'zehe', { amount: 500, unit: 'g' })).toBeUndefined();
  });
});

describe('prices', () => {
  it('reads the current price from the last entry', () => {
    expect(currentPrice(noodles())).toBeUndefined();
    expect(currentPrice(noodles([price(199), price(229, 13)]))).toBe(229);
  });

  it('shows the direction since the last change', () => {
    expect(priceTrend(noodles([price(199), price(229, 13)]))).toEqual({
      direction: 'up',
      since: '2026-11-13T10:00:00.000Z',
      diffCents: 30,
    });
    expect(priceTrend(noodles([price(229), price(199, 13)]))).toMatchObject({
      direction: 'down',
      diffCents: -30,
    });
    expect(priceTrend(noodles([price(199)]))).toEqual({ direction: 'none' });
    expect(priceTrend(noodles())).toEqual({ direction: 'none' });
  });

  it('does not append the same amount again', () => {
    const product = noodles([price(199)]);
    expect(addPrice(product, price(199, 14))).toBe(product);
    expect(addPrice(product, price(229, 14)).prices.map((p) => p.cents)).toEqual([199, 229]);
  });

  it('keeps the last 200 entries', () => {
    let product = noodles();
    for (let i = 0; i < 201; i += 1) product = addPrice(product, price(100 + i));
    expect(product.prices).toHaveLength(200);
    expect(product.prices[0]?.cents).toBe(101);
    expect(currentPrice(product)).toBe(300);
  });
});

describe('formatCents', () => {
  it('writes German money', () => {
    expect(formatCents(199, 'EUR').replace(/\u00a0/g, ' ')).toBe('1,99 €');
    expect(formatCents(0, 'EUR').replace(/\u00a0/g, ' ')).toBe('0,00 €');
  });
});

describe('needsFood and sortToAssign', () => {
  const product = (id: number, name: string, foodId?: string): Product => ({
    id: `00000000-0000-4000-8000-00000000001${String(id)}`,
    name,
    ...(foodId === undefined ? {} : { foodId }),
    eans: [],
    prices: [],
  });

  it('needs a food exactly when foodId is missing', () => {
    expect(needsFood(product(1, 'Birnen'))).toBe(true);
    expect(needsFood(product(2, 'Spaghetti', 'spaghetti'))).toBe(false);
  });

  it('keeps only products without food, sorted by name in German ("Äpfel" before "Birnen")', () => {
    const list = [
      product(1, 'Birnen'),
      product(2, 'Spaghetti', 'spaghetti'),
      product(3, 'Äpfel'),
      product(4, 'Zucker'),
    ];
    expect(sortToAssign(list).map((p) => p.name)).toEqual(['Äpfel', 'Birnen', 'Zucker']);
  });
});

describe('sortToFill', () => {
  const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

  it('lists only products without a fill, by name', () => {
    const base = { eans: [], prices: [] };
    const list: Product[] = [
      { ...base, id: id(3), name: 'Zimt' },
      { ...base, id: id(4), name: 'Reis', pack: { amount: 500, unit: 'g' } },
      { ...base, id: id(5), name: 'Äpfel' },
    ];
    expect(sortToFill(list).map((p) => p.name)).toEqual(['Äpfel', 'Zimt']);
  });
});

describe('withFoodOfProduct (V14)', () => {
  const milk: Product = { ...noodles(), foodId: 'milch' };
  const row = (n: number, productId: string | undefined, foodId?: string) => ({
    n,
    ...(productId === undefined ? {} : { productId }),
    ...(foodId === undefined ? {} : { foodId }),
  });

  it('gives the food only to rows of the product that have none', () => {
    const rows = [
      row(1, milk.id),
      row(2, milk.id),
      row(3, milk.id, 'sahne'),
      row(4, '00000000-0000-4000-8000-000000000002'),
      row(5, undefined),
    ];
    expect(withFoodOfProduct(rows, milk)).toEqual([
      { n: 1, productId: milk.id, foodId: 'milch' },
      { n: 2, productId: milk.id, foodId: 'milch' },
    ]);
  });

  it('returns nothing for a product without a food', () => {
    expect(withFoodOfProduct([row(1, noodles().id)], noodles())).toEqual([]);
  });
});

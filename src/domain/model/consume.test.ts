// Tests the rules of „Verbraucht“ and „Weggeworfen“ and the leftover item with fixed data (V9, ADR-011).
import { describe, expect, it } from 'vitest';
import { consumeAmount, leftoverItem } from './consume.ts';
import type { PantryItem, Product, Recipe } from './schema.ts';
import { defaultSettings } from './settings.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item = (extra: Partial<PantryItem>): PantryItem => ({
  id: id(1),
  name: 'Zutat',
  locationId: 'kuehlschrank',
  ...extra,
});
const flour = item({ name: 'Mehl', amount: 500, unit: 'g' });
const rest = (portions: number): PantryItem =>
  item({ name: 'Rest', leftover: { recipeId: id(9), portions } });

describe('consumeAmount', () => {
  it('keeps half of 500 g', () => {
    expect(consumeAmount(flour, { kind: 'fraction', left: 0.5 })).toEqual({
      ok: true,
      left: { amount: 250, unit: 'g' },
      gone: { amount: 250, unit: 'g' },
    });
  });

  it('takes `all` as nothing left', () => {
    expect(consumeAmount(flour, { kind: 'all' })).toEqual({
      ok: true,
      gone: { amount: 500, unit: 'g' },
    });
  });

  it('converts the amount left into the unit of the item: 300 g of 1 kg', () => {
    const kilo = item({ amount: 1, unit: 'kg' });
    expect(consumeAmount(kilo, { kind: 'left', amount: 300, unit: 'g' })).toEqual({
      ok: true,
      left: { amount: 0.3, unit: 'kg' },
      gone: { amount: 0.7, unit: 'kg' },
    });
  });

  it('refuses more than there is: 600 g left of 500 g', () => {
    const result = consumeAmount(flour, { kind: 'left', amount: 600, unit: 'g' });
    expect(result).toMatchObject({ ok: false, findings: [{ code: 'too-much' }] });
  });

  it('refuses another unit family: 100 g left of 2 zehe', () => {
    const garlic = item({ amount: 2, unit: 'zehe' });
    const result = consumeAmount(garlic, { kind: 'left', amount: 100, unit: 'g' });
    expect(result).toMatchObject({ ok: false, findings: [{ code: 'unit-family' }] });
  });

  it('converts ml over the measures: 100 ml left of 400 g cream (K6)', () => {
    const cream = item({ amount: 400, unit: 'g' });
    expect(
      consumeAmount(cream, { kind: 'left', amount: 100, unit: 'ml' }, undefined, { gPerMl: 1 }),
    ).toEqual({
      ok: true,
      left: { amount: 100, unit: 'g' },
      gone: { amount: 300, unit: 'g' },
    });
    expect(consumeAmount(cream, { kind: 'left', amount: 100, unit: 'ml' })).toMatchObject({
      ok: false,
      findings: [{ code: 'unit-family' }],
    });
  });

  it('refuses an amount equal to what there is, nothing would be taken', () => {
    const result = consumeAmount(flour, { kind: 'left', amount: 500, unit: 'g' });
    expect(result).toMatchObject({ ok: false, findings: [{ code: 'nothing-taken' }] });
  });

  it('rounds the portions of a leftover down: half of 3 is 1', () => {
    expect(consumeAmount(rest(3), { kind: 'fraction', left: 0.5 })).toEqual({
      ok: true,
      left: { portions: 1 },
      gone: { portions: 2 },
    });
  });

  it('treats a quarter of 1 portion as `all`', () => {
    expect(consumeAmount(rest(1), { kind: 'fraction', left: 0.25 })).toEqual({
      ok: true,
      gone: { portions: 1 },
    });
  });

  it('knows only `all` for an item without a quantity', () => {
    const milk = item({ name: 'Milch' });
    expect(consumeAmount(milk, { kind: 'all' })).toEqual({ ok: true, gone: {} });
    expect(consumeAmount(milk, { kind: 'fraction', left: 0.5 })).toMatchObject({
      ok: false,
      findings: [{ code: 'no-amount' }],
    });
    expect(consumeAmount(milk, { kind: 'left', amount: 1, unit: 'l' })).toMatchObject({
      ok: false,
    });
  });
});

describe('leftoverItem', () => {
  const soup = { id: id(9), title: 'Linsensuppe' } as Recipe;

  it('names the rest, puts it in the fridge and sets the date from `leftoverDays`', () => {
    expect(leftoverItem(soup, 2, '2026-11-21', { ...defaultSettings, leftoverDays: 3 })).toEqual({
      name: 'Rest von Linsensuppe',
      locationId: 'kuehlschrank',
      bestBefore: '2026-11-24',
      leftover: { recipeId: id(9), portions: 2 },
    });
  });

  it('takes the first location when there is no fridge', () => {
    const settings = { ...defaultSettings, locations: [{ id: 'keller', name: 'Keller' }] };
    expect(leftoverItem(soup, 1, '2026-11-21', settings).locationId).toBe('keller');
  });
});

describe('consumeAmount with the product (ADR-048)', () => {
  const wine: Product = {
    id: id(5),
    name: 'Testwein',
    eans: [],
    prices: [],
    packUnit: 'flasche',
    pack: { amount: 750, unit: 'ml' },
  };
  const chips: Product = { id: id(6), name: 'Testchips', eans: [], prices: [], packUnit: 'tuete' };
  const bottles = (amount: number): PantryItem => item({ productId: wine.id, amount, unit: 'ml' });
  const bags = (amount: number): PantryItem =>
    item({ productId: chips.id, amount, unit: 'packung' });
  const ml = (amount: number) => ({ amount, unit: 'ml' });

  it('takes one whole pack', () => {
    expect(consumeAmount(bottles(1500), { kind: 'packs', n: 1 }, wine)).toEqual({
      ok: true,
      left: ml(750),
      gone: ml(750),
    });
  });

  it('keeps half of a whole pack when all are closed', () => {
    expect(consumeAmount(bottles(1500), { kind: 'fraction', left: 0.5 }, wine)).toEqual({
      ok: true,
      left: ml(1125),
      gone: ml(375),
    });
  });

  it('keeps a quarter of the open pack', () => {
    expect(consumeAmount(bottles(1050), { kind: 'fraction', left: 0.25 }, wine)).toEqual({
      ok: true,
      left: ml(937.5),
      gone: ml(112.5),
    });
  });

  it('refuses a fraction that would add to the open pack', () => {
    const result = consumeAmount(bottles(1050), { kind: 'fraction', left: 0.75 }, wine);
    expect(result).toMatchObject({ ok: false, findings: [{ code: 'too-much' }] });
  });

  it('counts packs without a fill', () => {
    expect(consumeAmount(bags(3), { kind: 'packs', n: 1 }, chips)).toEqual({
      ok: true,
      left: { amount: 2, unit: 'packung' },
      gone: { amount: 1, unit: 'packung' },
    });
    expect(consumeAmount(bags(3), { kind: 'packs', n: 4 }, chips)).toMatchObject({
      ok: false,
      findings: [{ code: 'too-much' }],
    });
    expect(consumeAmount(bags(3), { kind: 'packs', n: 3 }, chips)).toEqual(
      consumeAmount(bags(3), { kind: 'all' }, chips),
    );
  });

  it('rounds a fraction of counted packs down, 0 means all', () => {
    expect(consumeAmount(bags(3), { kind: 'fraction', left: 0.5 }, chips)).toMatchObject({
      ok: true,
      left: { amount: 1 },
    });
    expect(consumeAmount(bags(1), { kind: 'fraction', left: 0.5 }, chips)).toEqual({
      ok: true,
      gone: { amount: 1, unit: 'packung' },
    });
  });

  it('refuses packs without a matching view', () => {
    expect(consumeAmount(bottles(1500), { kind: 'packs', n: 1 })).toMatchObject({
      ok: false,
      findings: [{ code: 'unit-family' }],
    });
  });

  it('keeps the old rules without a product', () => {
    expect(consumeAmount(bottles(1500), { kind: 'fraction', left: 0.5 })).toEqual({
      ok: true,
      left: ml(750),
      gone: ml(750),
    });
  });
});

describe('consumeAmount with a count without unit (K12, ADR-073)', () => {
  const onion = (extra: Partial<PantryItem>): PantryItem =>
    item({ name: 'Zwiebel', foodId: 'zwiebel', ...extra });
  it('treats 4 onions without unit like 4 stueck', () => {
    const choice = { kind: 'left', amount: 1, unit: 'stueck' } as const;
    const bare = consumeAmount(onion({ amount: 4 }), choice);
    const counted = consumeAmount(onion({ amount: 4, unit: 'stueck' }), choice);
    expect(bare).toEqual({ ok: true, left: { amount: 1 }, gone: { amount: 3 } });
    expect(counted).toEqual({
      ok: true,
      left: { amount: 1, unit: 'stueck' },
      gone: { amount: 3, unit: 'stueck' },
    });
  });
});

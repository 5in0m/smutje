// Tests reading the quantity text of Open Food Facts as a pack, multipacks in g or ml, and texts that give none (ADR-027).
import { describe, expect, it } from 'vitest';
import { offPack, parseOffQuantity } from './off-quantity.ts';

describe('parseOffQuantity', () => {
  it.each([
    ['500 g', { amount: 500, unit: 'g' }],
    ['1 kg', { amount: 1, unit: 'kg' }],
    ['0,5 l', { amount: 0.5, unit: 'l' }],
    ['1,5 L', { amount: 1.5, unit: 'l' }],
    ['330 ml', { amount: 330, unit: 'ml' }],
    ['6 x 0,33 l', { amount: 1980, unit: 'ml' }],
    ['33 cl', { amount: 330, unit: 'ml' }],
    ['250g', { amount: 250, unit: 'g' }],
    ['400 g ℮', { amount: 400, unit: 'g' }],
    ['4 x 125 g', { amount: 500, unit: 'g' }],
  ])('reads %s', (text, pack) => {
    expect(parseOffQuantity(text)).toEqual(pack);
  });

  it.each(['1 Stück', '', 'ca. 500 g', '0 g', '6 x 2 Stück', '200000 g', 'g'])(
    'gives no pack for %s',
    (text) => {
      expect(parseOffQuantity(text)).toBeUndefined();
    },
  );
});

describe('offPack', () => {
  it('takes the numeric fields in g or ml, any case', () => {
    expect(offPack({ productQuantity: 750, productQuantityUnit: 'ml' })).toEqual({
      amount: 750,
      unit: 'ml',
    });
    expect(offPack({ productQuantity: 500, productQuantityUnit: 'G' })).toEqual({
      amount: 500,
      unit: 'g',
    });
  });

  it('falls back to the quantity text', () => {
    expect(offPack({ productQuantity: 0, quantity: '1 kg' })).toEqual({ amount: 1, unit: 'kg' });
  });

  it('lets the fields go before the text', () => {
    expect(
      offPack({ productQuantity: 330, productQuantityUnit: 'ml', quantity: '6 x 0,33 l' }),
    ).toEqual({ amount: 330, unit: 'ml' });
  });

  it('gives nothing for an unknown unit and unreadable text', () => {
    expect(offPack({ productQuantityUnit: 'stück', quantity: 'x' })).toBeUndefined();
  });
});

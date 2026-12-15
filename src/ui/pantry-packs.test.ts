// Tests the pantry editor in packs: start from the amount, −/+, open rest below one pack, total amount (ADR-048).
import { describe, expect, it } from 'vitest';
import type { Product } from '../domain/model/schema.ts';
import { amountOfPacks, packStateOf, stepPacks } from './pantry-packs.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const fill = { amount: 750, unit: 'ml' } as const;
const wine: Product = {
  id: ID(1),
  name: 'Testwein',
  eans: [],
  packUnit: 'flasche',
  pack: fill,
  prices: [],
};
const chips: Product = { id: ID(2), name: 'Testchips', eans: [], packUnit: 'tuete', prices: [] };

describe('packStateOf', () => {
  it('reads the amount as whole packs and the open rest', () => {
    expect(packStateOf('1050', 'ml', wine)).toEqual({
      mode: { kind: 'fill', unit: 'ml', fill },
      packs: 1,
      open: '300',
    });
    expect(packStateOf('1,05', 'l', wine)).toMatchObject({ packs: 1, open: '0,3' });
    expect(packStateOf('1500', 'ml', wine)).toMatchObject({ packs: 2, open: '' });
    expect(packStateOf('3', 'packung', chips)).toEqual({
      mode: { kind: 'count', unit: 'packung' },
      packs: 3,
      open: '',
    });
  });

  it('reads a whole count in the pack unit or packung of a product with fill as packs', () => {
    expect(packStateOf('1', 'flasche', wine)).toEqual({
      mode: { kind: 'fill', unit: 'ml', fill },
      packs: 1,
      open: '',
    });
    expect(packStateOf('2', 'packung', wine)).toMatchObject({ packs: 2 });
    expect(packStateOf('1,5', 'flasche', wine)).toBeUndefined();
  });

  it('starts an empty amount at 0 packs in the fill or the count unit', () => {
    expect(packStateOf('', '', wine)).toMatchObject({
      mode: { kind: 'fill', unit: 'ml' },
      packs: 0,
    });
    expect(packStateOf('', '', chips)).toMatchObject({ mode: { kind: 'count', unit: 'packung' } });
  });

  it('keeps amount and unit for no product, another family or half a counted pack', () => {
    expect(packStateOf('2', 'stueck', undefined)).toBeUndefined();
    expect(packStateOf('200', 'g', wine)).toBeUndefined();
    expect(packStateOf('1,5', 'packung', chips)).toBeUndefined();
    expect(packStateOf('viel', 'ml', wine)).toBeUndefined();
  });
});

describe('amountOfPacks', () => {
  it('turns bottles typed as a count into the fill', () => {
    const state = packStateOf('1', 'flasche', wine);
    if (state === undefined) throw new Error('state');
    expect(amountOfPacks(state)).toEqual({ amount: '750', unit: 'ml' });
  });

  it('gives packs × fill + open in the unit of the item', () => {
    const state = packStateOf('', '', wine);
    if (state === undefined) throw new Error('state');
    expect(amountOfPacks({ ...stepPacks(stepPacks(state, 1), 1), open: '300' })).toEqual({
      amount: '1800',
      unit: 'ml',
    });
    expect(amountOfPacks({ ...state, packs: 1, mode: { kind: 'fill', unit: 'l', fill } })).toEqual({
      amount: '0,75',
      unit: 'l',
    });
    expect(amountOfPacks({ mode: { kind: 'count', unit: 'packung' }, packs: 3, open: '' })).toEqual(
      {
        amount: '3',
        unit: 'packung',
      },
    );
  });

  it('refuses an open rest of a whole pack or more, below 0 or not a number', () => {
    const state = { mode: { kind: 'fill', unit: 'ml', fill }, packs: 1, open: '750' } as const;
    expect(amountOfPacks(state)).toBeUndefined();
    expect(amountOfPacks({ ...state, open: '-1' })).toBeUndefined();
    expect(amountOfPacks({ ...state, open: 'etwas' })).toBeUndefined();
    expect(amountOfPacks({ ...state, open: '749,5' })).toEqual({ amount: '1499,5', unit: 'ml' });
  });

  it('never steps below 0 packs', () => {
    const state = { mode: { kind: 'count', unit: 'packung' }, packs: 0, open: '' } as const;
    expect(stepPacks(state, -1).packs).toBe(0);
  });
});

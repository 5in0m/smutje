// Tests the steps and hints for the amount of a shopping line with fixed lines (E23, ADR-075).
import { describe, expect, it } from 'vitest';
import type { ShoppingLine } from '../domain/model/schema.ts';
import { fieldText, packsHint, planAmountText, stepAmount } from './shopping-amount.ts';
import { lineAmountText } from './shopping-view.ts';

const line = (extra: Partial<ShoppingLine> = {}): ShoppingLine => ({
  key: 'zwiebel|count',
  name: 'Zwiebel',
  aisle: 'sonstiges',
  inPantry: false,
  manual: false,
  recipeIds: [],
  ...extra,
});
const packed = (extra: Partial<ShoppingLine> = {}): ShoppingLine =>
  line({
    productId: 'p1',
    pack: { amount: 500, unit: 'g' },
    packs: 1,
    amount: 400,
    unit: 'g',
    ...extra,
  });

describe('stepAmount without a product', () => {
  it('counts whole pieces up and down', () => {
    expect(stepAmount(line(), '3', 1)).toBe('4');
    expect(stepAmount(line(), '1', -1)).toBeUndefined();
    expect(stepAmount(line(), '2,5 Stück', 1)).toBe(fieldText(3, 'stueck'));
    expect(stepAmount(line(), '2,5 Stück', -1)).toBe(fieldText(2, 'stueck'));
  });

  it('starts at one from an empty field and never goes below it', () => {
    expect(stepAmount(line(), '', 1)).toBe('1');
    expect(stepAmount(line(), '', -1)).toBeUndefined();
  });

  it('has no step for weights, volumes or text', () => {
    expect(stepAmount(line(), '500 g', 1)).toBeUndefined();
    expect(stepAmount(line(), 'Mehl', 1)).toBeUndefined();
  });
});

describe('stepAmount with a pack', () => {
  it('steps by whole packs', () => {
    expect(stepAmount(packed(), '400 g', 1)).toBe(fieldText(1000, 'g'));
    expect(stepAmount(packed(), '400 g', -1)).toBeUndefined();
    expect(stepAmount(packed(), '', 1)).toBe(fieldText(1000, 'g'));
  });

  it('counts closed packs of a count product without a size', () => {
    const bottles = line({ productId: 'p2', packs: 2, packUnit: 'flasche' });
    expect(stepAmount(bottles, fieldText(2, 'flasche'), 1)).toBe(fieldText(3, 'flasche'));
    expect(stepAmount(bottles, fieldText(2, 'flasche'), -1)).toBe(fieldText(1, 'flasche'));
  });
});

describe('packsHint', () => {
  it('names the packs of the typed amount', () => {
    expect(packsHint(packed(), '1 kg')).toBe(lineAmountText({ ...packed(), packs: 2 }));
  });

  it('is empty without a product or without an amount', () => {
    expect(packsHint(line(), '1 kg')).toBe('');
    expect(packsHint(packed(), '')).toBe('');
  });
});

describe('planAmountText', () => {
  it('says what the plan counts, only for a line with an own amount', () => {
    expect(planAmountText(line())).toBeUndefined();
    expect(planAmountText(line({ planAmount: { amount: 500, unit: 'g' } }))).toBe(
      'Laut Plan: 500 g',
    );
    expect(planAmountText(line({ planAmount: {} }))).toBe('Laut Plan: ohne Menge');
  });
});

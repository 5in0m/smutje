// Tests the helpers of the basket and stock-in views: messages, pack limits, best-before, texts of waiting and sent baskets (ADR-026, ADR-028).
import { describe, expect, it } from 'vitest';
import type { BasketLine } from '../domain/model/basket.ts';
import { parseScan } from '../domain/model/ean.ts';
import { de } from './i18n/de.ts';
import {
  packsButton,
  packsLabel,
  packTextOf,
  scanMessage,
  sendText,
  fillProblems,
  unsentText,
  withBestBefore,
  withNewFill,
  withFood,
  withLookup,
  withNewPackKind,
  withPacks,
} from './stock-in-form.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-11-21T09:00:00.000Z';
const known: BasketLine = {
  eventId: id(1),
  code: '4006381333931',
  name: 'Testnudeln',
  productId: id(50),
  packs: 1,
  locationId: 'vorratsschrank',
  at: AT,
};

describe('scanMessage', () => {
  it('names a foreign QR code and a bad code, nothing for a good one', () => {
    expect(scanMessage(parseScan('https://example.com'))).toBe(de.scan.qrRejected);
    expect(scanMessage(parseScan('4006381333932'))).toBe(de.scan.badCode);
    expect(scanMessage(parseScan('12345'))).toBe(de.scan.badCode);
    expect(scanMessage(parseScan('4006381333931'))).toBeUndefined();
  });
});

describe('lines', () => {
  it('keeps packs between 1 and 1000', () => {
    expect(withPacks(known, -1).packs).toBe(1);
    expect(withPacks(known, 1).packs).toBe(2);
    expect(withPacks({ ...known, packs: 1000 }, 1).packs).toBe(1000);
  });

  it('sets and removes best-before', () => {
    const dated = withBestBefore(known, '2026-11-24');
    expect(dated.bestBefore).toBe('2026-11-24');
    expect('bestBefore' in withBestBefore(dated, '')).toBe(false);
  });

  it('writes the pack of a product', () => {
    const product = {
      id: id(50),
      name: 'Testnudeln',
      eans: [],
      prices: [],
      pack: { amount: 500, unit: 'g' as const },
    };
    expect(packTextOf(product)).toBe('500 g');
    expect(packTextOf(undefined)).toBe('');
  });
});

describe('texts', () => {
  it('names a waiting basket by day and number of lines', () => {
    const basket = { basketId: id(9), origin: 'basket' as const, lines: [known], confirmedAt: AT };
    expect(unsentText({ basket, createdAt: AT })).toBe('Korb vom 21.11., ungesendet (1)');
  });

  it('joins booked, merged, taken codes and refused', () => {
    expect(
      sendText({ sent: 1, booked: 3, tx: 4, merged: ['Hafermilch'], codeTaken: 1, rejected: 1 }),
    ).toBe(
      '3 Artikel im Vorrat gebucht. „Hafermilch“ gab es schon; zusammengelegt. Der Code gehört schon zu einem anderen Produkt; ohne Code gebucht. Der Server hat den Korb abgelehnt. Er bleibt auf diesem Gerät.',
    );
    expect(sendText({ sent: 0, booked: 0, tx: null, merged: [], codeTaken: 0, rejected: 0 })).toBe(
      '',
    );
    const atHome = { sent: 1, booked: 2, tx: 4, merged: [], codeTaken: 0, rejected: 0 };
    expect(sendText(atHome, de.stockIn.booked)).toBe('2 Einträge im Vorrat.');
  });
});

describe('new product lines (K4)', () => {
  const fresh: BasketLine = {
    eventId: id(2),
    code: '4012345678901',
    name: '4012345678901',
    newProduct: { code: '4012345678901' },
    at: AT,
  };

  it('sets and clears the pack unit; `packung` is the default and stays out', () => {
    const bottle = withNewPackKind(fresh, 'flasche');
    expect(bottle.newProduct?.packUnit).toBe('flasche');
    expect(withNewPackKind(bottle, 'packung').newProduct).toEqual({ code: '4012345678901' });
  });

  it('sets the fill from text with a comma and drops it for text that is no amount', () => {
    expect(withNewFill(fresh, '0,75', 'l').newProduct?.pack).toEqual({ amount: 0.75, unit: 'l' });
    expect(
      withNewFill(withNewFill(fresh, '750', 'ml'), 'x', 'ml').newProduct?.pack,
    ).toBeUndefined();
    expect(withNewFill(fresh, '0', 'ml').newProduct?.pack).toBeUndefined();
    expect(withNewFill(fresh, '1.000', 'g').newProduct?.pack).toEqual({ amount: 1000, unit: 'g' });
    expect(fillProblems([withNewFill(fresh, 'x', 'g')], { [fresh.eventId]: 'x' })).toEqual({
      [fresh.eventId]: de.findings.amount,
    });
    expect(fillProblems([fresh], { [fresh.eventId]: '' })).toEqual({});
  });

  it('takes name, fill and food of a lookup (V13)', () => {
    const picked = withLookup(fresh, {
      name: 'Hartweizen-Spaghetti',
      pack: { amount: 500, unit: 'g' },
      foodId: 'nudeln',
    });
    expect(picked.name).toBe('Hartweizen-Spaghetti');
    expect(picked.foodId).toBe('nudeln');
    expect(picked.newProduct).toMatchObject({
      name: 'Hartweizen-Spaghetti',
      pack: { amount: 500, unit: 'g' },
    });
    expect(withLookup(fresh, {})).toEqual(fresh);
    expect(withLookup(known, { name: 'X' })).toEqual(known);
  });

  it('names the count after the pack unit of the new product', () => {
    const bottle = withNewPackKind(fresh, 'flasche');
    expect(packsLabel(bottle, undefined)).toBe('Flaschen');
    expect(packsButton(de.pantry.more, bottle, undefined)).toBe('1 Flasche mehr');
    expect(packsLabel(fresh, undefined)).toBe('Packungen');
  });
});

describe('withFood (V14)', () => {
  const line: BasketLine = {
    eventId: id(2),
    name: 'Milch',
    newProduct: { code: '4012345678901' },
    at: AT,
  };

  it('sets and removes the food of a line', () => {
    const set = withFood(line, 'milch');
    expect(set.foodId).toBe('milch');
    expect(withFood(set, null)).toEqual(line);
  });
});

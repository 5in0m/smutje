// Tests the product helpers of the interface: price input, trend text, packs in the pantry, base price, form and
// findings (ADR-012, ADR-048).
import { describe, expect, it } from 'vitest';
import type { Food, PantryItem, Product } from '../domain/model/schema.ts';
import {
  centsInput,
  codesOf,
  basePriceText,
  fromProductForm,
  packText,
  parseCents,
  priceLabel,
  priceRows,
  priceTrendText,
  productFindings,
  productsForFood,
  restatedText,
  stockText,
  toProductForm,
  withCode,
  withoutCode,
} from './product-form.ts';
import { findingText } from './recipe-form.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ANNA = ID(90);
const noodlesFood: Food = {
  id: 'nudeln',
  name: 'Nudeln',
  synonyms: [],
  aisle: 'trockenware',
  season: [],
  available: [1],
  diet: 'vegan',
};
const noodles: Product = {
  id: ID(1),
  name: 'Spaghetti',
  foodId: 'nudeln',
  eans: ['4001234567890'],
  pack: { amount: 500, unit: 'g' },
  prices: [
    { at: '2026-11-03T08:00:00.000Z', by: ANNA, cents: 199 },
    { at: '2026-11-12T08:00:00.000Z', by: ID(91), cents: 229 },
  ],
};
const item = (amount: number | undefined, unit: PantryItem['unit']): PantryItem => ({
  id: ID(5),
  name: 'Spaghetti',
  locationId: 'vorratsschrank',
  productId: ID(1),
  ...(amount === undefined ? {} : { amount }),
  ...(unit === undefined ? {} : { unit }),
});
const nbsp = (text: string): string => text.replace(/\u00a0/g, ' ');

describe('price input', () => {
  it('reads euros and cents without floats', () => {
    expect(parseCents('1,99')).toBe(199);
    expect(parseCents('2')).toBe(200);
    expect(parseCents('2,5 €')).toBe(250);
    expect(parseCents('0.07')).toBe(7);
    expect(parseCents(' ')).toBeUndefined();
    expect(parseCents('1,999')).toBeNull();
    expect(parseCents('-1')).toBeNull();
    expect(parseCents('abc')).toBeNull();
  });

  it('shows cents with a comma', () => {
    expect(centsInput(199)).toBe('1,99');
    expect(centsInput(5)).toBe('0,05');
    expect(centsInput(undefined)).toBe('');
  });
});

describe('texts', () => {
  it('names the trend with the day of the last change', () => {
    expect(priceTrendText(noodles)).toBe('teurer seit 12.11.');
    const [first, second] = noodles.prices;
    if (first === undefined || second === undefined) throw new Error('prices');
    expect(priceTrendText({ ...noodles, prices: [second, { ...first, at: second.at }] })).toBe(
      'billiger seit 12.11.',
    );
    expect(priceTrendText({ ...noodles, prices: [first] })).toBe('');
  });

  it('shows the history newest first with the name of the account', () => {
    const rows = priceRows(noodles, 'EUR', [{ accountId: ANNA, name: 'Anna' }]);
    expect(rows.map((row) => ({ ...row, price: nbsp(row.price) }))).toEqual([
      { date: '12.11.', price: '2,29 €', person: 'früheres Konto' },
      { date: '03.11.', price: '1,99 €', person: 'Anna' },
    ]);
  });

  it('shows the pantry amount in packs of the pack unit, with the open one', () => {
    const wine: Product = {
      id: ID(1),
      name: 'Testwein',
      eans: [],
      packUnit: 'flasche',
      pack: { amount: 750, unit: 'ml' },
      prices: [],
    };
    const chips: Product = {
      id: ID(1),
      name: 'Testchips',
      eans: [],
      packUnit: 'tuete',
      prices: [],
    };
    const kilo: Product = { ...noodles, pack: { amount: 1000, unit: 'g' } };
    expect(stockText(item(1500, 'ml'), wine)).toBe('2 Flaschen à 750 ml');
    expect(stockText(item(750, 'ml'), wine)).toBe('1 Flasche à 750 ml');
    expect(stockText(item(1050, 'ml'), wine)).toBe('1 Flasche + 300 ml offen');
    expect(stockText(item(300, 'ml'), wine)).toBe('Flasche angebrochen, 300 ml');
    expect(stockText(item(3, 'packung'), chips)).toBe('3 Tüten');
    expect(stockText(item(1, 'packung'), chips)).toBe('1 Tüte');
    expect(stockText(item(2000, 'g'), kilo)).toBe('2 Packungen à 1 kg');
    expect(stockText(item(1200, 'g'), noodles)).toBe('2 Packungen + 200 g offen');
    expect(stockText(item(undefined, undefined), noodles)).toBeUndefined();
    expect(stockText(item(2, 'stueck'), noodles)).toBeUndefined();
    expect(stockText(item(1000, 'g'), undefined)).toBeUndefined();
  });

  it('names pack unit, fill, price label and base price', () => {
    const wine: Product = {
      ...noodles,
      packUnit: 'flasche',
      pack: { amount: 750, unit: 'ml' },
      prices: [{ at: '2026-11-03T08:00:00.000Z', by: ANNA, cents: 499 }],
    };
    expect(packText(wine)).toBe('Flasche · 750 ml');
    expect(packText(noodles)).toBe('Packung · 500 g');
    expect(packText({ id: ID(2), name: 'Chips', eans: [], packUnit: 'tuete', prices: [] })).toBe(
      'Tüte',
    );
    expect(packText({ id: ID(2), name: 'Brot', eans: [], prices: [] })).toBe('');
    expect(priceLabel(wine)).toBe('Preis je Flasche');
    expect(priceLabel(undefined)).toBe('Preis je Packung');
    expect(nbsp(basePriceText(wine, 'EUR'))).toBe('6,65 € je l');
    expect(nbsp(basePriceText({ ...wine, pack: { amount: 10, unit: 'stueck' } }, 'EUR'))).toBe(
      '0,50 € je Stück',
    );
    expect(basePriceText({ ...wine, prices: [] }, 'EUR')).toBe('');
  });

  it('says how many counted items a new fill restates', () => {
    const chips: Product = {
      id: ID(1),
      name: 'Testchips',
      eans: [],
      packUnit: 'tuete',
      pack: { amount: 150, unit: 'g' },
      prices: [],
    };
    expect(restatedText([item(3, 'packung')], chips)).toBe('1 Eintrag im Vorrat in g umgerechnet.');
    expect(restatedText([item(3, 'packung'), { ...item(1, 'packung'), id: ID(6) }], chips)).toBe(
      '2 Einträge im Vorrat in g umgerechnet.',
    );
    expect(restatedText([item(300, 'g')], chips)).toBe('');
  });

  it('offers the products of the chosen food, or all', () => {
    const rice: Product = { id: ID(2), name: 'Reis', eans: [], prices: [] };
    expect(productsForFood([noodles, rice], 'nudeln')).toEqual([noodles]);
    expect(productsForFood([noodles, rice], undefined)).toEqual([noodles, rice]);
  });
});

describe('product form', () => {
  it('turns a product into fields and back', () => {
    const form = toProductForm(noodles, [noodlesFood]);
    expect(form).toEqual({
      name: 'Spaghetti',
      food: 'Nudeln',
      packKind: 'packung',
      packAmount: '500',
      packUnit: 'g',
      price: '2,29',
      eans: '4001234567890',
    });
    expect(fromProductForm({ ...form, eans: '4001234567890, 12345678' }, [noodlesFood])).toEqual({
      ok: true,
      draft: {
        name: 'Spaghetti',
        foodId: 'nudeln',
        eans: ['4001234567890', '12345678'],
        pack: { amount: 500, unit: 'g' },
      },
      cents: 229,
    });
  });

  it('sends a pack unit other than packung', () => {
    const empty = toProductForm(undefined, []);
    expect(fromProductForm({ ...empty, name: 'Wein', packKind: 'flasche' }, [])).toMatchObject({
      draft: { name: 'Wein', eans: [], packUnit: 'flasche' },
    });
    expect(toProductForm({ ...noodles, packUnit: 'glas' }, [noodlesFood]).packKind).toBe('glas');
  });

  it('leaves out an empty pack and an empty price', () => {
    const empty = toProductForm(undefined, []);
    expect(fromProductForm({ ...empty, name: 'Brot' }, [])).toEqual({
      ok: true,
      draft: { name: 'Brot', eans: [] },
      cents: undefined,
    });
  });

  it('names an unknown food and a price that does not read', () => {
    const empty = toProductForm(undefined, []);
    const result = fromProductForm({ ...empty, food: 'Gibt es nicht', price: 'zwei' }, []);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(productFindings(result.findings)).toEqual({
      food: findingText({ level: 'error', path: 'foodId', code: 'unknown-food' }),
      price: 'Bitte einen Betrag wie 1,99 eingeben.',
    });
  });

  it('puts findings of the server on their fields', () => {
    expect(
      productFindings([
        { level: 'error', path: 'eans.1', code: 'ean-taken', params: { name: 'Penne' } },
        { level: 'error', path: 'eans.0', code: 'ean-format' },
        { level: 'error', path: 'pack.unit', code: 'pack-unit' },
        { level: 'error', path: 'pack.amount', code: 'too_small', params: { limit: 0 } },
        { level: 'error', path: 'id', code: 'in-use', params: { pantry: 1 } },
      ]),
    ).toEqual({
      eans: 'Dieser Strichcode gehört schon zu „Penne“. Ein Strichcode hat 8 bis 14 Ziffern.',
      packUnit: 'Bitte prüfe dieses Feld.',
      packAmount: 'Bitte ausfüllen.',
      general: 'Dieses Produkt liegt im Vorrat und kann nicht gelöscht werden.',
    });
  });
});

describe('barcodes in the form (V5)', () => {
  it('lists, removes and appends codes, each once', () => {
    const form = { ...toProductForm(undefined, []), eans: '4006381333931, 96385074 96385074' };
    expect(codesOf(form)).toEqual(['4006381333931', '96385074']);
    expect(withoutCode(form, '96385074').eans).toBe('4006381333931');
    expect(withCode(form, '0036000291452').eans).toBe('4006381333931 96385074 0036000291452');
    expect(withCode(form, '96385074')).toBe(form);
  });

  it('puts findings of add-ean on the barcodes', () => {
    expect(
      productFindings([{ level: 'error', path: 'code', code: 'too-many', params: { max: 10 } }]),
    ).toEqual({
      eans: 'Höchstens 10 Strichcodes je Produkt.',
    });
    expect(productFindings([{ level: 'error', path: 'code', code: 'check-digit' }])).toEqual({
      eans: 'Das ist kein gültiger Strichcode.',
    });
  });
});

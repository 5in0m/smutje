// Tests the sheet of a lookup at Open Food Facts: button rule, offered ticks, the body of „Übernehmen“, error texts (ADR-027).
import { describe, expect, it } from 'vitest';
import type { LookupPreview } from '../domain/contract/products.ts';
import type { Product } from '../domain/model/schema.ts';
import { de } from './i18n/de.ts';
import {
  applyBody,
  canLookup,
  currentOfForm,
  lookupChoices,
  lookupError,
  pickedFields,
  withLookupForm,
} from './product-lookup.ts';

const product: Product = {
  id: '00000000-0000-4000-8000-000000000001',
  name: '4006381333931',
  eans: ['4006381333931'],
  prices: [],
};
const preview: LookupPreview = {
  code: '4006381333931',
  name: 'Hartweizen-Spaghetti',
  brand: 'Testmühle',
  quantity: '0,5 kg',
  pack: { amount: 0.5, unit: 'kg' },
  foodId: 'nudeln',
  via: 'rule',
};
const foods = [{ id: 'nudeln', name: 'Nudeln' }];

describe('canLookup', () => {
  it('needs connection, switch and a code', () => {
    expect(canLookup({ offline: false, enabled: true, codes: 1 })).toBe(true);
    expect(canLookup({ offline: true, enabled: true, codes: 1 })).toBe(false);
    expect(canLookup({ offline: false, enabled: false, codes: 1 })).toBe(false);
    expect(canLookup({ offline: false, enabled: true, codes: 0 })).toBe(false);
  });
});

describe('lookupChoices', () => {
  it('offers name, pack and food, ticked where the product has nothing yet', () => {
    expect(lookupChoices(preview, product, foods)).toEqual([
      { field: 'name', label: 'Name', value: 'Hartweizen-Spaghetti', checked: true },
      { field: 'pack', label: 'Inhalt', value: '0,5 kg', checked: true },
      { field: 'foodId', label: 'Lebensmittel', value: 'Nudeln', checked: true },
    ]);
  });

  it('leaves out what is already the same and does not tick over own values', () => {
    const own: Product = {
      ...product,
      name: 'Hartweizen-Spaghetti',
      pack: { amount: 1, unit: 'kg' },
      foodId: 'reis',
    };
    expect(lookupChoices(preview, own, [...foods, { id: 'reis', name: 'Reis' }])).toEqual([
      { field: 'pack', label: 'Inhalt', value: '0,5 kg', checked: false },
      { field: 'foodId', label: 'Lebensmittel', value: 'Nudeln', checked: false },
    ]);
    const same: Product = { ...own, pack: { amount: 0.5, unit: 'kg' }, foodId: 'nudeln' };
    expect(lookupChoices(preview, same, foods)).toEqual([]);
  });
});

describe('applyBody', () => {
  it('sends only the ticked fields with the version', () => {
    expect(applyBody(preview, new Set(['name', 'foodId']), 3)).toEqual({
      version: 3,
      name: 'Hartweizen-Spaghetti',
      foodId: 'nudeln',
    });
    expect(applyBody(preview, new Set(), 3)).toBeUndefined();
  });
});

describe('pickedFields', () => {
  it('takes the ticked fields the preview has', () => {
    expect(pickedFields(preview, new Set(['name', 'pack', 'foodId']))).toEqual({
      name: 'Hartweizen-Spaghetti',
      pack: { amount: 0.5, unit: 'kg' },
      foodId: 'nudeln',
    });
  });

  it('gives an empty object for nothing ticked and no food without a suggestion', () => {
    expect(pickedFields(preview, new Set())).toEqual({});
    expect(pickedFields({ ...preview, foodId: null }, new Set(['name', 'foodId']))).toEqual({
      name: 'Hartweizen-Spaghetti',
    });
  });

  it('hands on plain data, even from a proxied preview (V16)', () => {
    // The sheet keeps the preview in Svelte state, which wraps it in proxies. The basket stores the pick in IndexedDB,
    // and a proxy there fails with DataCloneError; the line then stayed empty.
    const proxied = new Proxy(
      { ...preview, pack: new Proxy({ amount: 0.5, unit: 'kg' as const }, {}) },
      {},
    );
    const pick = pickedFields(proxied, new Set(['name', 'pack', 'foodId']));
    expect(structuredClone(pick)).toEqual({
      name: 'Hartweizen-Spaghetti',
      pack: { amount: 0.5, unit: 'kg' },
      foodId: 'nudeln',
    });
  });
});

describe('new-product form (V13)', () => {
  const foods = [{ id: 'nudeln', name: 'Nudeln' }];
  const form = {
    name: '',
    food: '',
    packKind: 'packung' as const,
    packAmount: '',
    packUnit: '' as const,
    price: '',
    eans: '4006381333931',
  };

  it('fills only the picked fields, the fill with a comma, the food by its name', () => {
    expect(
      withLookupForm(
        form,
        { name: 'Spaghetti', pack: { amount: 0.5, unit: 'kg' }, foodId: 'nudeln' },
        foods,
      ),
    ).toEqual({ ...form, name: 'Spaghetti', packAmount: '0,5', packUnit: 'kg', food: 'Nudeln' });
    expect(withLookupForm(form, {}, foods)).toEqual(form);
  });

  it('reads what the form holds now', () => {
    expect(currentOfForm(form, foods)).toEqual({ name: '' });
    expect(
      currentOfForm(
        { ...form, name: ' A ', packAmount: '0,5', packUnit: 'kg', food: 'Nudeln' },
        foods,
      ),
    ).toEqual({ name: 'A', pack: { amount: 0.5, unit: 'kg' }, foodId: 'nudeln' });
    expect(currentOfForm({ ...form, packAmount: 'x', packUnit: 'kg' }, foods)).toEqual({
      name: '',
    });
  });
});

describe('lookupError', () => {
  it('names an unknown code, slowing down and everything else', () => {
    expect(lookupError('unknown-code')).toBe(de.products.lookupNotFound);
    expect(lookupError('slow-down')).toBe(de.products.slowDown);
    expect(lookupError('off-failed')).toBe(de.products.lookupFailed);
  });
});

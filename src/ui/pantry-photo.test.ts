// Tests taking over a photo suggestion into the pantry form and the message for a refused photo (ADR-038).
import { describe, expect, it } from 'vitest';
import type { Food, Product } from '../domain/model/schema.ts';
import { de } from './i18n/de.ts';
import { toPantryForm } from './pantry-form.ts';
import { applySuggestion, photoErrorText, withSuggestion } from './pantry-photo.ts';
import { packStateOf } from './pantry-packs.ts';

const apple: Food = {
  id: 'apfel',
  name: 'Apfel',
  synonyms: [],
  aisle: 'obst',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
};
const suggestion = {
  name: 'Äpfel',
  foodId: 'apfel',
  via: 'ai' as const,
  amount: 1.5,
  unit: 'kg' as const,
  locationId: 'kuehlschrank',
};

describe('withSuggestion', () => {
  const form = { ...toPantryForm(undefined, [], 'vorratsschrank'), photoId: 'p' };

  it('takes name, food, amount, unit and the location, keeps the photo', () => {
    expect(withSuggestion(form, suggestion, [apple], false)).toEqual({
      ...form,
      name: 'Äpfel',
      food: 'Apfel',
      amount: '1,5',
      unit: 'kg',
      locationId: 'kuehlschrank',
    });
  });

  it('keeps a location the user picked and empties nothing that is typed', () => {
    const changed = withSuggestion(
      { ...form, amount: '3', unit: 'stueck' },
      { name: 'Birne', foodId: null, via: null, locationId: 'kuehlschrank' },
      [apple],
      true,
    );
    expect(changed).toMatchObject({ amount: '3', unit: 'stueck', locationId: 'vorratsschrank' });
  });

  it('keeps a typed name and food, fills an empty one', () => {
    const typed = withSuggestion(
      { ...form, name: 'Meine Äpfel', food: 'Birne' },
      suggestion,
      [apple],
      false,
    );
    expect(typed).toMatchObject({ name: 'Meine Äpfel', food: 'Birne', amount: '1,5', unit: 'kg' });
    const empty = withSuggestion(
      form,
      { name: 'Birne', foodId: null, via: null, locationId: 'kuehlschrank' },
      [apple],
      false,
    );
    expect(empty).toMatchObject({ name: 'Birne', food: '', amount: '', unit: '' });
  });
});

describe('applySuggestion', () => {
  const form = { ...toPantryForm(undefined, [], 'vorratsschrank'), photoId: 'p' };
  const product: Product = {
    id: 'p1',
    name: 'Mehl 500 g',
    eans: [],
    prices: [],
    pack: { amount: 500, unit: 'g' },
    packUnit: 'packung',
  };
  const flour = {
    name: 'Mehl',
    foodId: null,
    via: null,
    amount: 1,
    unit: 'kg' as const,
    locationId: 'vorratsschrank',
  };

  it('shows an amount from the suggestion in packs of the chosen product', () => {
    const result = applySuggestion(
      form,
      packStateOf('', '', product),
      flour,
      [apple],
      false,
      product,
    );
    expect(result.form).toMatchObject({ amount: '1', unit: 'kg' });
    expect(result.packState).toMatchObject({ packs: 2, open: '' });
  });

  it('leaves the packs alone when an amount was typed before', () => {
    const typed = { ...form, amount: '500', unit: 'g' as const };
    const before = packStateOf('500', 'g', product);
    const result = applySuggestion(typed, before, flour, [apple], false, product);
    expect(result.form).toMatchObject({ amount: '500', unit: 'g' });
    expect(result.packState).toBe(before);
  });

  it('has no packs without a product', () => {
    expect(
      applySuggestion(form, undefined, flour, [apple], false, undefined).packState,
    ).toBeUndefined();
  });
});

describe('photoErrorText', () => {
  it('says too large for 413 and the finding, else check or network', () => {
    expect(photoErrorText(413, undefined)).toBe(de.photo.tooLarge);
    expect(photoErrorText(422, { findings: [{ code: 'too-large' }] })).toBe(de.photo.tooLarge);
    expect(photoErrorText(422, { findings: [{ code: 'bad-image' }] })).toBe(de.findings.other);
    expect(photoErrorText(0, undefined)).toBe(de.errors.network);
  });
});

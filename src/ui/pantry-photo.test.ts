// Tests taking over a photo suggestion into the pantry form and the message for a refused photo (ADR-038).
import { describe, expect, it } from 'vitest';
import type { Food } from '../domain/model/schema.ts';
import { de } from './i18n/de.ts';
import { toPantryForm } from './pantry-form.ts';
import { photoErrorText, withSuggestion } from './pantry-photo.ts';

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

  it('keeps a location the user picked and empties what the suggestion lacks', () => {
    const changed = withSuggestion(
      { ...form, amount: '3', unit: 'stueck' },
      { name: 'Birne', foodId: null, via: null, locationId: 'kuehlschrank' },
      [apple],
      true,
    );
    expect(changed).toMatchObject({ food: '', amount: '', unit: '', locationId: 'vorratsschrank' });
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

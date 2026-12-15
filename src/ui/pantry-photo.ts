// Photos at pantry items in the browser: shrinking (1024 px, JPEG 0.8), the message for a refused photo and taking over a suggestion of „Was ist das?“ into empty fields only (ADR-038, Q5).
import type { PantryTextItem } from '../domain/contract/pantry.ts';
import { MAX_PHOTO_SIDE } from '../domain/model/photo.ts';
import type { Food, Product } from '../domain/model/schema.ts';
import { de } from './i18n/de.ts';
import { shrinkPhoto } from './import-photo.ts';
import type { PantryForm } from './pantry-form.ts';
import { packStateOf, type PackState } from './pantry-packs.ts';

export const PANTRY_PHOTO_QUALITY = 0.8;

/** Turned as in EXIF, at most 1024 px, JPEG; `undefined` if the browser cannot read it. */
export async function shrinkPantryPhoto(file: Blob): Promise<string | undefined> {
  return (await shrinkPhoto(file, MAX_PHOTO_SIDE, PANTRY_PHOTO_QUALITY))?.base64;
}

/** The text for a refused upload: too large, else unreadable or no connection. */
export function photoErrorText(status: number, body: unknown): string {
  const text = JSON.stringify(body ?? null);
  if (status === 413 || text.includes('"too-large"')) return de.photo.tooLarge;
  return status === 422 ? de.findings.other : de.errors.network;
}

/**
 * The form with a suggestion taken over: name, food, amount and unit, each only where the form has
 * nothing yet (amount and unit together: only without amount); the location follows the food only
 * while the user has not picked one.
 */
export function withSuggestion(
  form: PantryForm,
  item: PantryTextItem,
  foods: readonly Food[],
  locationChosen: boolean,
): PantryForm {
  const food = foods.find((entry) => entry.id === item.foodId);
  const amountEmpty = form.amount.trim() === '';
  return {
    ...form,
    name: form.name.trim() === '' ? item.name : form.name,
    food: form.food.trim() === '' ? (food?.name ?? '') : form.food,
    amount: amountEmpty
      ? item.amount === undefined
        ? ''
        : String(item.amount).replace('.', ',')
      : form.amount,
    unit: amountEmpty ? (item.unit ?? '') : form.unit,
    locationId: locationChosen ? form.locationId : item.locationId,
  };
}

/**
 * A suggestion taken over with a chosen product: an amount that came from the suggestion is shown in
 * packs again (500 g packs, suggestion 1 kg: two packs); an amount typed before stays as it is.
 * `form.amount` must already hold the packs counted so far (`flushPacks`).
 */
export function applySuggestion(
  form: PantryForm,
  packState: PackState | undefined,
  item: PantryTextItem,
  foods: readonly Food[],
  locationChosen: boolean,
  product: Product | undefined,
): { form: PantryForm; packState: PackState | undefined } {
  const next = withSuggestion(form, item, foods, locationChosen);
  const fromSuggestion = form.amount.trim() === '' && next.amount !== '';
  if (product === undefined || !fromSuggestion) return { form: next, packState };
  return { form: next, packState: packStateOf(next.amount, next.unit, product) };
}

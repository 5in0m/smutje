// Photos at pantry items in the browser: shrinking (1024 px, JPEG 0.8), the message for a refused photo and taking over a suggestion of „Was ist das?“ (ADR-038).
import type { PantryTextItem } from '../domain/contract/pantry.ts';
import { MAX_PHOTO_SIDE } from '../domain/model/photo.ts';
import type { Food } from '../domain/model/schema.ts';
import { de } from './i18n/de.ts';
import { shrinkPhoto } from './import-photo.ts';
import type { PantryForm } from './pantry-form.ts';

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
 * The form with a suggestion taken over: name, food, amount and unit; the location follows the food
 * only while the user has not picked one.
 */
export function withSuggestion(
  form: PantryForm,
  item: PantryTextItem,
  foods: readonly Food[],
  locationChosen: boolean,
): PantryForm {
  const food = foods.find((entry) => entry.id === item.foodId);
  return {
    ...form,
    name: item.name,
    food: food?.name ?? '',
    amount: item.amount === undefined ? '' : String(item.amount).replace('.', ','),
    unit: item.unit ?? '',
    locationId: locationChosen ? form.locationId : item.locationId,
  };
}

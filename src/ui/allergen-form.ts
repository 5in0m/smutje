// The „Enthält“ choice of the food editor: store the own value only when it differs from the default (M10, ADR-059).
import { ALLERGEN_CODES, type AllergenCode } from '../domain/model/schema.ts';

/** Ticked codes in the fixed order; `undefined` (remove the field) when they equal the default. */
export function formToAllergens(
  ticked: readonly AllergenCode[],
  defaults: readonly AllergenCode[],
): AllergenCode[] | undefined {
  const sorted = ALLERGEN_CODES.filter((c) => ticked.includes(c));
  const same = sorted.length === defaults.length && sorted.every((c) => defaults.includes(c));
  return same ? undefined : sorted;
}

/** Tick or untick one code. */
export function toggleAllergen(
  ticked: readonly AllergenCode[],
  code: AllergenCode,
): AllergenCode[] {
  return ticked.includes(code) ? ticked.filter((c) => c !== code) : [...ticked, code];
}

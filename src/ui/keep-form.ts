// Form of „Darf nie leer sein“ at a food or household article: switch, minimum with unit, own location; reads and writes `keep` and `locationId` (P34, step V11, ADR-053).
import { parseDecimal } from '../domain/model/decimal.ts';
import { packUnitOf } from '../domain/model/package.ts';
import type { Food, KeepStock, Product } from '../domain/model/schema.ts';
import { countUnitOf, UNIT_CODES, type UnitCode } from '../domain/model/units.ts';

export interface KeepForm {
  neverEmpty: boolean;
  /** As typed, a comma is allowed; empty = no minimum. */
  min: string;
  /** Empty = none chosen. */
  unit: UnitCode | '';
  /** Empty = „Nach Abteilung“. */
  locationId: string;
}

/** `needUnit`: a minimum without a unit; `badMin`: not a number above 0 (at most 1000). */
export type KeepFinding = 'needUnit' | 'badMin';

export function keepToForm(food: Pick<Food, 'keep' | 'locationId'>): KeepForm {
  const { keep } = food;
  return {
    neverEmpty: keep !== undefined,
    min: keep?.min === undefined ? '' : String(keep.min).replace('.', ','),
    unit: keep?.unit ?? '',
    locationId: food.locationId ?? '',
  };
}

/** `undefined` without the switch; an empty minimum gives only „nie leer“. */
export function formToKeep(
  form: KeepForm,
): { ok: true; keep: KeepStock | undefined } | { ok: false; finding: KeepFinding } {
  if (!form.neverEmpty) return { ok: true, keep: undefined };
  const text = form.min.trim();
  if (text === '') return { ok: true, keep: {} };
  const min = parseDecimal(text);
  if (min === undefined || min <= 0 || min > 1000) return { ok: false, finding: 'badMin' };
  if (form.unit === '') return { ok: false, finding: 'needUnit' };
  return { ok: true, keep: { min, unit: form.unit } };
}

/** The food with `keep` and `locationId` from the form; a field that is not set is left out. */
export function withKeep(
  food: Food,
  form: KeepForm,
): { ok: true; food: Food } | { ok: false; finding: KeepFinding } {
  const result = formToKeep(form);
  if (!result.ok) return result;
  const next: Food = { ...food };
  delete next.keep;
  delete next.locationId;
  return {
    ok: true,
    food: {
      ...next,
      ...(result.keep === undefined ? {} : { keep: result.keep }),
      ...(form.locationId === '' ? {} : { locationId: form.locationId }),
    },
  };
}

/** The choice for „Einheit“: first the count units of the products of this food, then all units. */
export function unitChoices(products: readonly Product[], foodId: string): UnitCode[] {
  const own = products
    .filter((product) => product.foodId === foodId)
    .map((product) => countUnitOf(packUnitOf(product)));
  return [...new Set([...own, ...UNIT_CODES])];
}

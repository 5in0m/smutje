// Form of the own nutrients per 100 g of a food: eight texts, all or none; reads and writes `nutrients` (M16, ADR-065).
import { parseDecimal } from '../domain/model/decimal.ts';
import { NUTRIENT_KEYS, type NutrientsPer100g } from '../domain/foods/nutrients/index.ts';
import { nutrientsSchema } from '../domain/model/schema.ts';

/** As typed, a comma is allowed; empty = no own value. */
export type NutrientsForm = Record<keyof NutrientsPer100g, string>;

const text = (value: number | undefined): string =>
  value === undefined ? '' : String(value).replace('.', ',');

/** The own values with a comma; all empty without them. */
export function nutrientsToForm(n?: NutrientsPer100g): NutrientsForm {
  const form = {} as NutrientsForm;
  for (const key of NUTRIENT_KEYS) form[key] = text(n?.[key]);
  return form;
}

/** All empty gives `undefined`; some empty is `partial`; a value outside 0–100 (kcal 0–900) or not a number is `range`. */
export function formToNutrients(
  form: NutrientsForm,
): { ok: true; value: NutrientsPer100g | undefined } | { ok: false; error: 'partial' | 'range' } {
  const typed = NUTRIENT_KEYS.map((key) => form[key].trim());
  if (typed.every((t) => t === '')) return { ok: true, value: undefined };
  if (typed.some((t) => t === '')) return { ok: false, error: 'partial' };
  const candidate: Record<string, number> = {};
  for (const key of NUTRIENT_KEYS) {
    const value = parseDecimal(form[key]);
    if (value === undefined) return { ok: false, error: 'range' };
    candidate[key] = value;
  }
  const parsed = nutrientsSchema.safeParse(candidate);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: 'range' };
}

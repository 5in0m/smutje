// The sheet after a lookup at Open Food Facts: which fields it offers as ticks, what „Übernehmen“ sends, which text
// an error shows; only fields that differ from the product are offered (ADR-027).
import { parseDecimal } from '../domain/model/decimal.ts';
import type { ApplyLookupRequest, LookupPreview } from '../domain/contract/products.ts';
import type { Pack, Product } from '../domain/model/schema.ts';
import { de } from './i18n/de.ts';
import { unitLabel } from './pantry-form.ts';
import type { ProductForm } from './product-form.ts';

export type LookupField = 'name' | 'pack' | 'foodId';

export interface LookupChoice {
  field: LookupField;
  label: string;
  value: string;
  /** Ticked at first. */
  checked: boolean;
}

const samePack = (a: Product['pack'], b: LookupPreview['pack']): boolean =>
  a !== undefined && b !== undefined && a.amount === b.amount && a.unit === b.unit;

/** The button only with connection, a code and the switch. */
export function canLookup(input: { offline: boolean; enabled: boolean; codes: number }): boolean {
  return !input.offline && input.enabled && input.codes > 0;
}

export function lookupChoices(
  preview: LookupPreview,
  product: Pick<Product, 'name' | 'pack' | 'foodId'>,
  foods: readonly { id: string; name: string }[],
): LookupChoice[] {
  const choices: LookupChoice[] = [];
  if (preview.name !== undefined && preview.name !== product.name) {
    choices.push({
      field: 'name',
      label: de.products.field.name,
      value: preview.name,
      checked: true,
    });
  }
  if (preview.pack !== undefined && !samePack(product.pack, preview.pack)) {
    const amount = String(preview.pack.amount).replace('.', ',');
    choices.push({
      field: 'pack',
      label: de.products.field.packAmount,
      value: `${amount} ${unitLabel(preview.pack.unit)}`,
      // A pack the household set by hand stays unless the user ticks.
      checked: product.pack === undefined,
    });
  }
  const food = foods.find((f) => f.id === preview.foodId);
  if (food !== undefined && food.id !== product.foodId) {
    choices.push({
      field: 'foodId',
      label: de.products.field.food,
      value: food.name,
      checked: product.foodId === undefined,
    });
  }
  return choices;
}

/** Only the ticked fields; nothing ticked → `undefined`. */
export function applyBody(
  preview: LookupPreview,
  ticked: ReadonlySet<LookupField>,
  version: number,
): ApplyLookupRequest | undefined {
  const body: ApplyLookupRequest = { version };
  if (ticked.has('name') && preview.name !== undefined) body.name = preview.name;
  if (ticked.has('pack') && preview.pack !== undefined) body.pack = preview.pack;
  if (ticked.has('foodId') && preview.foodId !== null) body.foodId = preview.foodId;
  return Object.keys(body).length > 1 ? body : undefined;
}

/** What „Übernehmen“ hands to a line or form that is not stored yet (V13, ADR-056). */
export type LookupPick = { name?: string; pack?: Pack; foodId?: string };

/** Only the ticked fields that the preview has; `foodId` only when Open Food Facts suggested a food. */
export function pickedFields(preview: LookupPreview, ticked: ReadonlySet<LookupField>): LookupPick {
  const pick: LookupPick = {};
  if (ticked.has('name') && preview.name !== undefined) pick.name = preview.name;
  // A copy: the preview may be Svelte state (a proxy), which IndexedDB cannot store (V16).
  if (ticked.has('pack') && preview.pack !== undefined) {
    pick.pack = { amount: preview.pack.amount, unit: preview.pack.unit };
  }
  if (ticked.has('foodId') && preview.foodId !== null) pick.foodId = preview.foodId;
  return pick;
}

/** What the new-product form holds now, as the lookup compares it (name, fill, food by its typed name). */
export function currentOfForm(
  form: ProductForm,
  foods: readonly { id: string; name: string }[],
): LookupPick & { name: string } {
  const amount = parseDecimal(form.packAmount);
  const pack: Pack | undefined =
    amount !== undefined && amount > 0 && form.packUnit !== ''
      ? { amount, unit: form.packUnit }
      : undefined;
  const food = foods.find((f) => f.name === form.food.trim());
  return {
    name: form.name.trim(),
    ...(pack === undefined ? {} : { pack }),
    ...(food === undefined ? {} : { foodId: food.id }),
  };
}

/** The new-product form with the picked fields filled in; saved only with „Speichern“ (V13). */
export function withLookupForm(
  form: ProductForm,
  pick: LookupPick,
  foods: readonly { id: string; name: string }[],
): ProductForm {
  const food = foods.find((f) => f.id === pick.foodId);
  return {
    ...form,
    ...(pick.name === undefined ? {} : { name: pick.name }),
    ...(pick.pack === undefined
      ? {}
      : { packAmount: String(pick.pack.amount).replace('.', ','), packUnit: pick.pack.unit }),
    ...(food === undefined ? {} : { food: food.name }),
  };
}

/** Text for a failed preview, by the error of the server. */
export function lookupError(error: string): string {
  if (error === 'unknown-code') return de.products.lookupNotFound;
  if (error === 'slow-down') return de.products.slowDown;
  if (error === 'network') return de.errors.network;
  return de.products.lookupFailed;
}

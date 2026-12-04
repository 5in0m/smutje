// Reads the free quantity text of Open Food Facts („500 g“, „6 x 0,33 l“) as a pack; anything else is no pack (ADR-012, ADR-027).
import type { Pack } from './schema.ts';
import type { UnitCode } from './units.ts';

/** Units Open Food Facts writes, with the unit of the pack and a factor to it. */
const UNITS: Readonly<Record<string, { unit: UnitCode; factor: number }>> = {
  g: { unit: 'g', factor: 1 },
  gr: { unit: 'g', factor: 1 },
  kg: { unit: 'kg', factor: 1 },
  ml: { unit: 'ml', factor: 1 },
  cl: { unit: 'ml', factor: 10 },
  l: { unit: 'l', factor: 1 },
};
/** Base unit of a multipack: grams or millilitres. */
const BASE: Readonly<Partial<Record<UnitCode, { unit: UnitCode; factor: number }>>> = {
  g: { unit: 'g', factor: 1 },
  kg: { unit: 'g', factor: 1000 },
  ml: { unit: 'ml', factor: 1 },
  l: { unit: 'ml', factor: 1000 },
};
const MAX_AMOUNT = 100_000;
// "[6 x] 0,33 l [℮]"; the estimate sign ℮ (or a plain "e") may follow.
const PATTERN = /^(?:(\d{1,3})\s*[x×*]\s*)?(\d+(?:[.,]\d+)?)\s*([a-z]+)(?:\s*[℮e])?$/;

const round2 = (value: number): number => Math.round(value * 100) / 100;

export function parseOffQuantity(q: string): Pack | undefined {
  const match = PATTERN.exec(q.trim().toLowerCase());
  if (match === null) return undefined;
  const [, countText, amountText = '', unitText = ''] = match;
  const known = UNITS[unitText];
  if (known === undefined) return undefined;
  const single = Number(amountText.replace(',', '.')) * known.factor;
  let pack: Pack = { amount: round2(single), unit: known.unit };
  if (countText !== undefined) {
    const base = BASE[known.unit];
    if (base === undefined) return undefined;
    pack = { amount: round2(Number(countText) * single * base.factor), unit: base.unit };
  }
  return pack.amount > 0 && pack.amount <= MAX_AMOUNT ? pack : undefined;
}

/**
 * The fill of a product: the numeric fields of Open Food Facts go first (g or ml, up to 100 000), else the
 * free quantity text (K4).
 */
export function offPack(input: {
  quantity?: string | undefined;
  productQuantity?: number | undefined;
  productQuantityUnit?: string | undefined;
}): Pack | undefined {
  const { quantity, productQuantity, productQuantityUnit } = input;
  const unit = productQuantityUnit?.trim().toLowerCase();
  if (
    productQuantity !== undefined &&
    productQuantity > 0 &&
    productQuantity <= MAX_AMOUNT &&
    (unit === 'g' || unit === 'ml')
  ) {
    return { amount: round2(productQuantity), unit };
  }
  return quantity === undefined ? undefined : parseOffQuantity(quantity);
}

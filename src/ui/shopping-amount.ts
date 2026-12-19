// Steps and hints for the amount of a shopping line (E23, ADR-075).
import { packsFor } from '../domain/model/product.ts';
import type { ShoppingLine } from '../domain/model/schema.ts';
import { WHOLE_COUNT_UNITS } from '../domain/model/shopping.ts';
import { parseAmountField } from '../domain/model/shopping-input.ts';
import { countUnitOf, type UnitCode } from '../domain/model/units.ts';
import { de, fill } from './i18n/de.ts';
import { lineAmountText } from './shopping-view.ts';
import { amountText } from './recipe-display.ts';

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** An amount as the field shows it, so that saving reads it back (E17). */
export const fieldText = (amount: number, unit: UnitCode | undefined): string =>
  amountText({ amount, name: '-', ...(unit === undefined ? {} : { unit }) });

type Parsed = NonNullable<ReturnType<typeof parseAmountField>>;

/** The packs the typed amount comes to (whole, at least 1), or `undefined` when the line has no packs. */
function packsOf(line: ShoppingLine, parsed: Parsed): number | undefined {
  if (line.packs === undefined) return undefined;
  if (line.pack !== undefined) {
    if (parsed.amount === null) return line.packs;
    const found = packsFor({ amount: parsed.amount, unit: parsed.unit ?? undefined }, line.pack);
    return found?.packs ?? line.packs;
  }
  const unit = countUnitOf(line.packUnit ?? 'packung');
  if (parsed.amount !== null && (parsed.unit ?? undefined) === unit) {
    return Math.max(Math.ceil(parsed.amount - 1e-9), 1);
  }
  return line.packs;
}

/**
 * The field text one pack or one piece more or less (delta 1 or −1), or `undefined` where no step makes
 * sense: weights and volumes without a pack, an unreadable text, or less than one.
 */
export function stepAmount(line: ShoppingLine, text: string, delta: 1 | -1): string | undefined {
  const parsed = parseAmountField(text);
  if (parsed === undefined) return undefined;
  if (line.packs !== undefined) {
    const n = packsOf(line, parsed) ?? line.packs;
    const next = n + delta;
    if (next < 1) return undefined;
    if (line.pack !== undefined) return fieldText(round2(next * line.pack.amount), line.pack.unit);
    return fieldText(next, countUnitOf(line.packUnit ?? 'packung'));
  }
  if (parsed.unit !== null && !WHOLE_COUNT_UNITS.includes(parsed.unit)) return undefined;
  const n = parsed.amount;
  if (n === null) return delta === 1 ? '1' : undefined;
  const next = delta === 1 ? Math.floor(n) + 1 : Math.ceil(n) - 1;
  if (next < 1) return undefined;
  return fieldText(next, parsed.unit ?? undefined);
}

/** What the typed amount means in packs, e.g. „2 Packungen (1 kg)“; empty without packs. */
export function packsHint(line: ShoppingLine, text: string): string {
  const parsed = parseAmountField(text);
  if (parsed === undefined || parsed.amount === null) return '';
  const packs = packsOf(line, parsed);
  if (packs === undefined) return '';
  return lineAmountText({ ...line, packs });
}

/** „Laut Plan: 500 g“ for a line with an own amount; `undefined` for any other line. */
export function planAmountText(line: ShoppingLine): string | undefined {
  if (line.planAmount === undefined) return undefined;
  const menge =
    line.planAmount.amount === undefined
      ? de.shopping.planAmountNone
      : fieldText(line.planAmount.amount, line.planAmount.unit);
  return fill(de.shopping.planAmount, { menge });
}

// Splits what is typed into „Was fehlt?“ into name and amount: amount in front or at the end, the name stays as typed (E16); the amount field of a line (E17).
import { DECIMAL_PATTERN, parseDecimal } from './decimal.ts';
import { readAmounts, readUnit } from '../ingredients/parse-line.ts';
import type { UnitCode } from './units.ts';

export interface ShoppingInput {
  name: string;
  amount?: number;
  unit?: UnitCode;
}

const MAX_AMOUNT = 100000;

const AMOUNT_AT_END = new RegExp(`^(.+?)\\s+(${DECIMAL_PATTERN})\\s*(\\p{L}+\\.?)?$`, 'u');

const isUsable = (amount: number): boolean => amount > 0 && amount <= MAX_AMOUNT;

function withAmount(name: string, amount: number, unit: UnitCode | undefined): ShoppingInput {
  return unit === undefined ? { name, amount } : { name, amount, unit };
}

/** `500 g Mehl`, `2–3 Zwiebeln` (upper number, to buy enough). */
function amountInFront(text: string): ShoppingInput | undefined {
  const amounts = readAmounts(text);
  if (amounts === undefined) return undefined;
  const amount = amounts.amountMax ?? amounts.amount;
  if (!isUsable(amount)) return undefined;
  const { unit, rest } = readUnit(amounts.rest);
  const name = rest.trim();
  return name === '' ? undefined : withAmount(name, amount, unit);
}

/** `Mehl 500 g`, `Eier 6`; a word after the number counts only if it is a unit. */
function amountAtEnd(text: string): ShoppingInput | undefined {
  const match = AMOUNT_AT_END.exec(text);
  if (match?.[1] === undefined || match[2] === undefined) return undefined;
  const amount = parseDecimal(match[2]);
  if (amount === undefined || !isUsable(amount)) return undefined;
  const name = match[1].trim();
  if (match[3] === undefined) return { name, amount };
  const { unit, rest } = readUnit(match[3]);
  if (unit === undefined || rest.trim() !== '') return undefined;
  return withAmount(name, amount, unit);
}

/** Name and, if typed in front or at the end, amount and unit. */
export function splitShoppingText(text: string): ShoppingInput {
  const trimmed = text.trim();
  if (trimmed === '') return { name: '' };
  return amountInFront(trimmed) ?? amountAtEnd(trimmed) ?? { name: trimmed };
}

/**
 * Reads the field „Menge“ of a line (E17): empty removes the amount; else only an amount with an
 * optional unit counts, nothing more. `undefined` when the field holds anything else.
 */
export function parseAmountField(
  value: string,
): { amount: number | null; unit: UnitCode | null } | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return { amount: null, unit: null };
  const split = splitShoppingText(`x ${trimmed}`);
  if (split.name !== 'x' || split.amount === undefined) return undefined;
  return { amount: split.amount, unit: split.unit ?? null };
}

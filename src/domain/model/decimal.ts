// Reads a typed decimal number the German way: comma decimal, dot thousands (P54).

/** Digits of a number as typed, for use inside larger patterns: `1.000,5`, `1,5`, `1.5`, `12`. */
export const DECIMAL_PATTERN = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?(?!\d)|\d*[.,]\d+|\d+`;

const THOUSANDS = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/;
const PLAIN = /^(?:\d*[.,]\d+|\d+)$/;

/** `undefined` for empty or anything else than one number; never negative. */
export function parseDecimal(text: string): number | undefined {
  const trimmed = text.trim();
  let normal: string;
  if (THOUSANDS.test(trimmed)) normal = trimmed.replaceAll('.', '').replace(',', '.');
  else if (PLAIN.test(trimmed)) normal = trimmed.replace(',', '.');
  else return undefined;
  const value = Number(normal);
  return Number.isFinite(value) ? value : undefined;
}

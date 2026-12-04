// Reads free text of the pantry ("2 kg Kartoffeln, Butter bis 3.12.") line by line, without AI; today is a parameter (ADR-031).
import { parseIngredientLine } from '../ingredients/parse-line.ts';
import type { UnitCode } from './units.ts';

export const MAX_PANTRY_LINES = 50;

export interface PantryLine {
  name: string;
  amount?: number;
  unit?: UnitCode;
  bestBefore?: string;
}

/** `bis` or `MHD`, then day.month. with an optional year of two or four digits, at the end of a line. */
const BEST_BEFORE = /\s+(?:bis|mhd)\s+(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?$/i;

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

/** `YYYY-MM-DD` if the day exists in that year, else `undefined`. */
function validDate(year: number, month: number, day: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  const exists =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return exists ? `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}` : undefined;
}

/** Without a year: the next such date from `today` on (today counts); a leap day may lie some years ahead. */
function nextDate(month: number, day: number, today: string): string | undefined {
  const startYear = Number(today.slice(0, 4));
  for (let year = startYear; year <= startYear + 8; year += 1) {
    const date = validDate(year, month, day);
    if (date !== undefined && date >= today) return date;
  }
  return undefined;
}

function splitBestBefore(line: string, today: string): { rest: string; bestBefore?: string } {
  const match = BEST_BEFORE.exec(line);
  if (match?.[1] === undefined || match[2] === undefined) return { rest: line };
  const day = Number(match[1]);
  const month = Number(match[2]);
  const yearText = match[3];
  const bestBefore =
    yearText === undefined
      ? nextDate(month, day, today)
      : validDate(yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText), month, day);
  return bestBefore === undefined
    ? { rest: line }
    : { rest: line.slice(0, match.index), bestBefore };
}

/** One line per part; the rest after the date goes through the ingredient reader (amount, unit, name). */
export function parsePantryText(text: string, today: string): PantryLine[] {
  const lines: PantryLine[] = [];
  for (const part of text.split(/\r?\n|, |; /)) {
    const trimmed = part.trim();
    if (trimmed === '') continue;
    const { rest, bestBefore } = splitBestBefore(trimmed, today);
    const ingredient = parseIngredientLine(rest);
    if (ingredient === undefined) continue;
    const line: PantryLine = { name: ingredient.name };
    if (ingredient.amount !== undefined) line.amount = ingredient.amount;
    if (ingredient.unit !== undefined) line.unit = ingredient.unit;
    if (bestBefore !== undefined) line.bestBefore = bestBefore;
    lines.push(line);
    if (lines.length === MAX_PANTRY_LINES) break;
  }
  return lines;
}

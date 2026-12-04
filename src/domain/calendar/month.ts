// Pure date functions of the month view: the 42 days of a month grid, the month of a date, months forward and back (T1, P13).
import { addDays, weekDays } from '../model/week.ts';

const GRID_DAYS = 42;
const pad = (value: number): string => String(value).padStart(2, '0');

/** Always 42 days (six weeks), from the start of the week that holds the 1st of `month` ('YYYY-MM'). */
export function monthGrid(month: string, weekStart: number): string[] {
  const first = weekDays(`${month}-01`, weekStart)[0] ?? `${month}-01`;
  return Array.from({ length: GRID_DAYS }, (_, index) => addDays(first, index));
}

/** 'YYYY-MM' of a date 'YYYY-MM-DD'. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** `n` months after (or, negative, before) `month`. */
export function addMonths(month: string, n: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  const index = year * 12 + (number - 1) + n;
  return `${String(Math.floor(index / 12))}-${pad((index % 12) + 1)}`;
}

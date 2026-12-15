// Pure date functions of the week plan: days, weekday, the seven days of a week; dates are `YYYY-MM-DD` (ARCHITECTURE.md §6).

const DAY_MS = 86_400_000;
const pad = (value: number): string => String(value).padStart(2, '0');

function utcOf(date: string): number {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function isoOf(time: number): string {
  const date = new Date(time);
  return `${String(date.getUTCFullYear())}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function addDays(date: string, days: number): string {
  return isoOf(utcOf(date) + days * DAY_MS);
}

/** 1 = Monday … 7 = Sunday. */
export function weekdayOf(date: string): number {
  const day = new Date(utcOf(date)).getUTCDay();
  return day === 0 ? 7 : day;
}

/** The days the week view shows: `date` and the six after it, or the week that holds `date` (W2). */
export function viewDays(
  date: string,
  weekView: 'today' | 'weekStart',
  weekStart: number,
): string[] {
  if (weekView === 'weekStart') return weekDays(date, weekStart);
  return Array.from({ length: 7 }, (_, index) => addDays(date, index));
}

/** The seven days of the week that contains `date`, starting on `weekStart` (1 = Monday … 7 = Sunday). */
export function weekDays(date: string, weekStart: number): string[] {
  const back = (weekdayOf(date) - weekStart + 7) % 7;
  const first = addDays(date, -back);
  return Array.from({ length: 7 }, (_, index) => addDays(first, index));
}

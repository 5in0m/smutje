// Evaluation of purchases: time ranges, ranking, calendar grid, product × month and spending; pure, today is a parameter (ADR-012, ADR-035).
import type { FrequentItem } from '../foods/suggest.ts';
import type { Purchase } from './schema.ts';
import { addDays, weekDays } from './week.ts';

/** Both days included. */
export type Range = { from: string; to: string };
export type RangeKind = '30d' | '90d' | 'year' | 'all';
export const RANGE_KINDS: readonly RangeKind[] = ['30d', '90d', 'year', 'all'];

export function rangeOf(kind: RangeKind, today: string): Range {
  switch (kind) {
    case '30d':
      return { from: addDays(today, -29), to: today };
    case '90d':
      return { from: addDays(today, -89), to: today };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'all':
      return { from: '0000-01-01', to: today };
  }
}

export interface RankedItem {
  key: string;
  name: string;
  count: number;
  totalCents: number | undefined;
}

function keyOf(purchase: Purchase): string {
  if (purchase.productId !== undefined) return `product:${purchase.productId}`;
  if (purchase.foodId !== undefined) return `food:${purchase.foodId}`;
  return `name:${purchase.name.toLowerCase()}`;
}

/** Groups by `productId`, else `foodId`, else lower-case name; `count` = number of purchases (not packs); `totalCents` = sum of the known totals, `undefined` if none is known; by `count` descending, then `name` (de); at most `limit`. */
export function topItems(
  purchases: readonly Purchase[],
  range: Range,
  limit: number,
): RankedItem[] {
  const groups = new Map<string, RankedItem>();
  for (const purchase of purchases) {
    if (purchase.date < range.from || purchase.date > range.to) continue;
    const key = keyOf(purchase);
    const item = groups.get(key) ?? { key, name: purchase.name, count: 0, totalCents: undefined };
    item.count += 1;
    if (purchase.totalCents !== undefined) {
      item.totalCents = (item.totalCents ?? 0) + purchase.totalCents;
    }
    groups.set(key, item);
  }
  return [...groups.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de'))
    .slice(0, Math.max(0, limit));
}

/** What was bought how often in the last 365 days (today included), for the suggestions of the shopping list (P22). */
export function frequentItems(
  purchases: readonly Purchase[],
  today: string,
  limit = 50,
): FrequentItem[] {
  return topItems(purchases, { from: addDays(today, -364), to: today }, limit).map(
    ({ key, name, count }) => ({ key, name, count }),
  );
}

function inRange(purchase: Purchase, range: Range): boolean {
  return purchase.date >= range.from && purchase.date <= range.to;
}

/** Purchases per day; keys are `YYYY-MM-DD`, only days with purchases. */
export function dailyCounts(purchases: readonly Purchase[], range: Range): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const purchase of purchases) {
    if (inRange(purchase, range)) counts[purchase.date] = (counts[purchase.date] ?? 0) + 1;
  }
  return counts;
}

export type HeatLevel = 0 | 1 | 2 | 3 | 4;
export interface HeatCell {
  /** `null` for the cells before 1 January and after 31 December. */
  date: string | null;
  count: number;
  level: HeatLevel;
}

/** Value at rank `share` (0–1) of the ascending list. */
function quantile(sorted: readonly number[], share: number): number {
  return sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
}

/** Makes a function from a count to its level 1–4 by the quartiles of the days with purchases; fewer than 4 such days: `min(count, 4)`. */
export function levelOf(counts: Record<string, number>): (count: number) => HeatLevel {
  const sorted = Object.values(counts)
    .filter((count) => count > 0)
    .sort((a, b) => a - b);
  const clamp = (count: number): HeatLevel => (count <= 0 ? 0 : (Math.min(count, 4) as HeatLevel));
  if (sorted.length < 4) return clamp;
  const [q1, q2, q3] = [0.25, 0.5, 0.75].map((share) => quantile(sorted, share));
  return (count) => {
    if (count <= 0) return 0;
    if (count <= (q1 ?? 0)) return 1;
    if (count <= (q2 ?? 0)) return 2;
    return count <= (q3 ?? 0) ? 3 : 4;
  };
}

/** Columns are weeks (starting on `weekStart`, 1 = Monday … 7 = Sunday), rows the seven weekdays; cells outside the year have `date: null`. */
export function heatmapGrid(
  counts: Record<string, number>,
  year: number,
  weekStart: number,
): { weeks: HeatCell[][] } {
  const first = `${String(year)}-01-01`;
  const last = `${String(year)}-12-31`;
  const level = levelOf(counts);
  const weeks: HeatCell[][] = [];
  let start = weekDays(first, weekStart)[0] ?? first;
  while (start <= last) {
    weeks.push(
      weekDays(start, weekStart).map((date): HeatCell => {
        if (date < first || date > last) return { date: null, count: 0, level: 0 };
        const count = counts[date] ?? 0;
        return { date, count, level: level(count) };
      }),
    );
    start = addDays(start, 7);
  }
  return { weeks };
}

export interface ProductMonthRow {
  key: string;
  name: string;
  /** Purchases in January … December (12 numbers). */
  months: number[];
}

/** The `limit` most bought products of the year, with their purchases per month. */
export function productByMonth(
  purchases: readonly Purchase[],
  year: number,
  limit: number,
): ProductMonthRow[] {
  const range = { from: `${String(year)}-01-01`, to: `${String(year)}-12-31` };
  const top = topItems(purchases, range, limit);
  const rows = new Map<string, ProductMonthRow>(
    top.map((item) => [item.key, { key: item.key, name: item.name, months: Array(12).fill(0) }]),
  );
  for (const purchase of purchases) {
    if (!inRange(purchase, range)) continue;
    const row = rows.get(keyOf(purchase));
    const month = Number(purchase.date.slice(5, 7)) - 1;
    if (row) row.months[month] = (row.months[month] ?? 0) + 1;
  }
  return top.flatMap((item) => rows.get(item.key) ?? []);
}

export interface SpendPeriod {
  /** Week: first day `YYYY-MM-DD`; month: `YYYY-MM`. */
  label: string;
  /** First day of the week or month. */
  from: string;
  totalCents: number;
  /** Purchases without a known total. */
  unknown: number;
}

function periodStart(date: string, by: 'week' | 'month', weekStart: number): string {
  return by === 'week' ? (weekDays(date, weekStart)[0] ?? date) : `${date.slice(0, 7)}-01`;
}

function nextPeriod(from: string, by: 'week' | 'month'): string {
  if (by === 'week') return addDays(from, 7);
  const month = Number(from.slice(5, 7));
  const year = Number(from.slice(0, 4));
  return month === 12
    ? `${String(year + 1)}-01-01`
    : `${String(year)}-${String(month + 1).padStart(2, '0')}-01`;
}

/** Sum per week or month in whole cents, every period of the range included (also those without purchases). */
export function spendPerPeriod(
  purchases: readonly Purchase[],
  range: Range,
  by: 'week' | 'month',
  weekStart: number,
): SpendPeriod[] {
  const periods = new Map<string, SpendPeriod>();
  const lastStart = periodStart(range.to, by, weekStart);
  for (
    let from = periodStart(range.from, by, weekStart);
    from <= lastStart;
    from = nextPeriod(from, by)
  ) {
    periods.set(from, {
      label: by === 'week' ? from : from.slice(0, 7),
      from,
      totalCents: 0,
      unknown: 0,
    });
  }
  for (const purchase of purchases) {
    if (!inRange(purchase, range)) continue;
    const period = periods.get(periodStart(purchase.date, by, weekStart));
    if (!period) continue;
    if (purchase.totalCents === undefined) period.unknown += 1;
    else period.totalCents += purchase.totalCents;
  }
  return [...periods.values()];
}

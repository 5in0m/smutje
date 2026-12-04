// Layout of the evaluation in an own SVG: ranking bars (rows of 32 px, width = count / maxCount), calendar cells (12 px, 2 px apart), spending bars, tinted table cells, texts for screen readers (ADR-035).
import { formatCents } from '../domain/model/product.ts';
import {
  levelOf,
  type HeatCell,
  type HeatLevel,
  type ProductMonthRow,
  type RankedItem,
  type SpendPeriod,
} from '../domain/model/stats.ts';
import { weekDays } from '../domain/model/week.ts';
import { de, fill } from './i18n/de.ts';

export const ROW_HEIGHT = 32;
export const BAR_HEIGHT = 20;
/** Longer names are cut in the chart; the list below shows them in full. */
export const LABEL_CHARS = 18;
/** How many products the ranking shows. */
export const TOP_LIMIT = 10;

export interface BarRow {
  key: string;
  name: string;
  label: string;
  count: number;
  countText: string;
  /** Top edge of the row in px. */
  y: number;
  /** Share of the bar area, 0–100. */
  widthPercent: number;
}

export function shortLabel(name: string, max = LABEL_CHARS): string {
  const chars = Array.from(name);
  return chars.length <= max
    ? name
    : `${chars
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`;
}

export function barRows(items: readonly RankedItem[]): BarRow[] {
  const maxCount = Math.max(1, ...items.map((item) => item.count));
  return items.map((item, index) => ({
    key: item.key,
    name: item.name,
    label: shortLabel(item.name),
    count: item.count,
    countText: fill(de.stats.count, { n: item.count }),
    y: index * ROW_HEIGHT,
    widthPercent: (item.count / maxCount) * 100,
  }));
}

export function chartHeight(rows: number): number {
  return rows * ROW_HEIGHT;
}

/** One sentence per product, for `aria-label` of the chart. */
export function chartSummary(items: readonly RankedItem[]): string {
  return items.map((item) => fill(de.stats.summary, { name: item.name, n: item.count })).join(' ');
}

export const HEAT_CELL = 12;
export const HEAT_GAP = 2;
/** Room left of the cells for the weekday names and above them for the month names, in px. */
export const HEAT_LEFT = 30;
export const HEAT_TOP = 18;

const dateFormat = new Intl.DateTimeFormat('de-DE', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});
const weekdayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('de-DE', { month: 'short', timeZone: 'UTC' });

const utc = (date: string): Date => new Date(`${date}T00:00:00Z`);

/** „16.11.2026“ */
export const dateText = (date: string): string => dateFormat.format(utc(date));

/** Short month name of a month number 1–12, e.g. „Mär“. */
export const monthName = (month: number): string =>
  monthFormat.format(new Date(Date.UTC(2026, month - 1, 1)));

export interface HeatSquare {
  date: string;
  x: number;
  y: number;
  level: HeatLevel;
  /** Text for the tooltip. */
  text: string;
}

/** The cells of days of the year, positioned; cells outside the year are left out. */
export function heatSquares(weeks: readonly (readonly HeatCell[])[]): HeatSquare[] {
  return weeks.flatMap((week, column) =>
    week.flatMap((cell, row) =>
      cell.date === null
        ? []
        : [
            {
              date: cell.date,
              x: HEAT_LEFT + column * (HEAT_CELL + HEAT_GAP),
              y: HEAT_TOP + row * (HEAT_CELL + HEAT_GAP),
              level: cell.level,
              text: fill(de.stats.calendar.day, { datum: dateText(cell.date), n: cell.count }),
            },
          ],
    ),
  );
}

export function heatSize(weekCount: number): { width: number; height: number } {
  return {
    width: HEAT_LEFT + weekCount * (HEAT_CELL + HEAT_GAP),
    height: HEAT_TOP + 7 * (HEAT_CELL + HEAT_GAP),
  };
}

/** Weekday names in the order of the rows. */
export function weekdayNames(weekStart: number): string[] {
  return weekDays('2026-11-23', weekStart).map((date) => weekdayFormat.format(utc(date)));
}

/** Month names above the first week that holds a 1st of the month. */
export function monthMarks(weeks: readonly (readonly HeatCell[])[]): { x: number; text: string }[] {
  return weeks.flatMap((week, column) => {
    const first = week.find((cell) => cell.date?.endsWith('-01'));
    return first?.date
      ? [
          {
            x: HEAT_LEFT + column * (HEAT_CELL + HEAT_GAP),
            text: monthName(Number(first.date.slice(5, 7))),
          },
        ]
      : [];
  });
}

export interface SpendBar {
  from: string;
  label: string;
  sumText: string;
  y: number;
  widthPercent: number;
  /** Text for the tooltip and the list. */
  text: string;
}

/** One bar per week or month; the label of a week is its first day, of a month its short name. */
export function spendBars(
  periods: readonly SpendPeriod[],
  by: 'week' | 'month',
  currency: string,
): SpendBar[] {
  const max = Math.max(1, ...periods.map((period) => period.totalCents));
  return periods.map((period, index) => {
    const label =
      by === 'week'
        ? `${String(Number(period.from.slice(8, 10)))}.${String(Number(period.from.slice(5, 7)))}.`
        : `${monthName(Number(period.from.slice(5, 7)))} ${period.from.slice(2, 4)}`;
    const sumText = formatCents(period.totalCents, currency);
    return {
      from: period.from,
      label,
      sumText,
      y: index * ROW_HEIGHT,
      widthPercent: (period.totalCents / max) * 100,
      text: fill(de.stats.spend.summary, { label, summe: sumText }),
    };
  });
}

export interface MonthTableRow {
  key: string;
  name: string;
  cells: { count: number; level: HeatLevel }[];
}

/** Rows of the product × month table; the tint of a cell is judged on all cells together, by the same scale as the calendar. */
export function monthTable(rows: readonly ProductMonthRow[]): MonthTableRow[] {
  const all: Record<string, number> = {};
  for (const row of rows) {
    row.months.forEach((count, index) => {
      if (count > 0) all[`${row.key}:${String(index)}`] = count;
    });
  }
  const level = levelOf(all);
  return rows.map((row) => ({
    key: row.key,
    name: row.name,
    cells: row.months.map((count) => ({ count, level: level(count) })),
  }));
}

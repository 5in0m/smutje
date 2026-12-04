// Tests the bar layout of the ranking: widths, rows, cut labels, summary (ADR-035).
import { expect, it } from 'vitest';
import { heatmapGrid, type RankedItem } from '../domain/model/stats.ts';
import {
  heatSize,
  heatSquares,
  monthMarks,
  monthTable,
  spendBars,
  weekdayNames,
  barRows,
  chartHeight,
  chartSummary,
  shortLabel,
} from './stats-chart.ts';

const items: RankedItem[] = [
  { key: 'a', name: 'Spaghetti', count: 4, totalCents: undefined },
  { key: 'b', name: 'Zwiebeln', count: 2, totalCents: 120 },
  { key: 'c', name: 'Salz', count: 1, totalCents: undefined },
];

it('scales the bars to the largest count, rows 32 px apart', () => {
  expect(barRows(items).map((row) => [row.y, row.widthPercent, row.countText])).toEqual([
    [0, 100, '4×'],
    [32, 50, '2×'],
    [64, 25, '1×'],
  ]);
  expect(chartHeight(3)).toBe(96);
  expect(barRows([])).toEqual([]);
});

it('cuts long names with an ellipsis and keeps short ones', () => {
  expect(shortLabel('Spaghetti')).toBe('Spaghetti');
  expect(shortLabel('Bio-Vollmilch 3,8 % Fett')).toBe('Bio-Vollmilch 3,8…');
  expect(Array.from(shortLabel('Bio-Vollmilch 3,8 % Fett'))).toHaveLength(18);
});

it('sums up every product in one sentence each', () => {
  expect(chartSummary(items.slice(0, 2))).toBe(
    'Spaghetti wurde 4-mal gekauft. Zwiebeln wurde 2-mal gekauft.',
  );
});

it('places calendar cells 14 px apart and leaves out the days outside the year', () => {
  const { weeks } = heatmapGrid({ '2026-01-01': 2 }, 2026, 1);
  const squares = heatSquares(weeks);
  expect(squares).toHaveLength(365);
  expect(squares[0]).toEqual({
    date: '2026-01-01',
    x: 30,
    y: 18 + 3 * 14,
    level: 2,
    text: '1.1.2026: 2 Einkäufe',
  });
  expect(squares[4]?.x).toBe(30 + 14);
  expect(heatSize(53)).toEqual({ width: 30 + 53 * 14, height: 18 + 7 * 14 });
});

it('names the weekdays from the start of the week and marks the months', () => {
  expect(weekdayNames(1)).toEqual(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
  expect(weekdayNames(7)[0]).toBe('So');
  const marks = monthMarks(heatmapGrid({}, 2026, 1).weeks);
  expect(marks).toHaveLength(12);
  expect(marks[0]).toEqual({ x: 30, text: 'Jan' });
});

it('draws spending bars to the largest sum and writes the sums in euros', () => {
  const bars = spendBars(
    [
      { label: '2026-11-02', from: '2026-11-02', totalCents: 428, unknown: 1 },
      { label: '2026-11-09', from: '2026-11-09', totalCents: 214, unknown: 0 },
    ],
    'week',
    'EUR',
  );
  expect(bars.map((bar) => [bar.label, bar.sumText, bar.widthPercent, bar.y])).toEqual([
    ['2.11.', '4,28\u00a0€', 100, 0],
    ['9.11.', '2,14\u00a0€', 50, 32],
  ]);
  expect(bars[0]?.text).toBe('2.11.: 4,28\u00a0€');
});

it('tints the product × month cells on one scale', () => {
  const table = monthTable([
    { key: 'a', name: 'A', months: [1, 0, 2, 3, 5, 0, 0, 0, 0, 0, 0, 0] },
    { key: 'b', name: 'B', months: [8, 0, 0, 0, 0, 0, 0, 0, 0, 13, 0, 21] },
  ]);
  expect(table[0]?.cells.slice(0, 5).map((cell) => cell.level)).toEqual([1, 0, 1, 2, 2]);
  expect(table[1]?.cells.filter((cell) => cell.count > 0).map((cell) => cell.level)).toEqual([
    3, 3, 4,
  ]);
});

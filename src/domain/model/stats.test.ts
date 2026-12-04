// Tests the time ranges, the ranking, the calendar grid, product × month and the spending of purchases with a fixed today (ADR-035).
import { describe, expect, it } from 'vitest';
import type { Purchase } from './schema.ts';
import {
  dailyCounts,
  frequentItems,
  heatmapGrid,
  productByMonth,
  rangeOf,
  spendPerPeriod,
  topItems,
} from './stats.ts';

const TODAY = '2026-11-20';

let next = 0;
function bought(name: string, date: string, extra: Partial<Purchase> = {}): Purchase {
  next += 1;
  return {
    id: `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`,
    date,
    name,
    amount: 1,
    origin: 'shopping',
    ...extra,
  };
}

describe('rangeOf', () => {
  it('counts back from today, both days included', () => {
    expect(rangeOf('30d', TODAY)).toEqual({ from: '2026-10-22', to: TODAY });
    expect(rangeOf('90d', TODAY)).toEqual({ from: '2026-08-23', to: TODAY });
    expect(rangeOf('year', TODAY)).toEqual({ from: '2026-01-01', to: TODAY });
    expect(rangeOf('all', TODAY)).toEqual({ from: '0000-01-01', to: TODAY });
  });
});

describe('topItems', () => {
  const range = rangeOf('30d', TODAY);

  it('ranks by number of purchases and leaves out those outside the range', () => {
    const purchases = [
      bought('Spaghetti', '2026-11-01', { productId: 'p-spaghetti', totalCents: 129 }),
      bought('Zwiebeln', '2026-11-02', { foodId: 'zwiebel' }),
      bought('Spaghetti', '2026-11-10', { productId: 'p-spaghetti', totalCents: 139 }),
      bought('Zwiebeln', '2026-11-12', { foodId: 'zwiebel' }),
      bought('Spaghetti', '2026-11-20', { productId: 'p-spaghetti' }),
      bought('Salz', '2026-10-21', { foodId: 'salz', totalCents: 49 }),
    ];
    expect(topItems(purchases, range, 10)).toEqual([
      { key: 'product:p-spaghetti', name: 'Spaghetti', count: 3, totalCents: 268 },
      { key: 'food:zwiebel', name: 'Zwiebeln', count: 2, totalCents: undefined },
    ]);
  });

  it('breaks ties by name in German order and keeps the limit', () => {
    const purchases = [
      bought('Zucker', '2026-11-01'),
      bought('Äpfel', '2026-11-01'),
      bought('Butter', '2026-11-01'),
    ];
    expect(topItems(purchases, range, 2).map((item) => item.name)).toEqual(['Äpfel', 'Butter']);
    expect(topItems(purchases, range, 0)).toEqual([]);
  });

  it('groups by product before food before lower-case name', () => {
    const purchases = [
      bought('Milch', '2026-11-01', { productId: 'p-milch', foodId: 'milch' }),
      bought('Milch', '2026-11-02', { foodId: 'milch' }),
      bought('Hafermilch', '2026-11-03', { foodId: 'milch' }),
      bought('Brot', '2026-11-04'),
      bought('brot', '2026-11-05'),
    ];
    expect(topItems(purchases, range, 10).map((item) => [item.key, item.count])).toEqual([
      ['name:brot', 2],
      ['food:milch', 2],
      ['product:p-milch', 1],
    ]);
  });
});

describe('frequentItems', () => {
  it('counts the last 365 days including today, without totals', () => {
    const purchases = [
      bought('Salz', '2025-11-21', { foodId: 'salz', totalCents: 49 }),
      bought('Pfeffer', '2025-11-20', { foodId: 'pfeffer' }),
      bought('Salz', TODAY, { foodId: 'salz' }),
    ];
    expect(frequentItems(purchases, TODAY)).toEqual([{ key: 'food:salz', name: 'Salz', count: 2 }]);
  });

  it('keeps at most 50 by default', () => {
    const purchases = Array.from({ length: 60 }, (_, i) => bought(`Ding ${String(i)}`, TODAY));
    expect(frequentItems(purchases, TODAY)).toHaveLength(50);
    expect(frequentItems(purchases, TODAY, 3)).toHaveLength(3);
  });
});

describe('dailyCounts', () => {
  it('counts the purchases of each day inside the range and skips empty days', () => {
    const purchases = [
      bought('A', '2026-11-01'),
      bought('B', '2026-11-01'),
      bought('C', '2026-11-03'),
      bought('D', '2025-12-31'),
    ];
    expect(dailyCounts(purchases, { from: '2026-01-01', to: '2026-12-31' })).toEqual({
      '2026-11-01': 2,
      '2026-11-03': 1,
    });
  });
});

describe('heatmapGrid', () => {
  it('puts 1 January 2026 (a Thursday) into row 4 of the first week, with empty cells before', () => {
    const { weeks } = heatmapGrid({ '2026-01-01': 2 }, 2026, 1);
    const first = weeks[0];
    expect(first?.map((cell) => cell.date)).toEqual([
      null,
      null,
      null,
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
    ]);
    expect(first?.[3]).toEqual({ date: '2026-01-01', count: 2, level: 2 });
    expect(first?.[0]).toEqual({ date: null, count: 0, level: 0 });
  });

  it('has a week more than 52 in every year with Monday first (53, in some leap years 54)', () => {
    expect(heatmapGrid({}, 2026, 1).weeks).toHaveLength(53);
    expect(heatmapGrid({}, 2027, 1).weeks).toHaveLength(53);
    expect(heatmapGrid({}, 2012, 1).weeks).toHaveLength(54);
    expect(heatmapGrid({}, 2026, 7).weeks).toHaveLength(53);
    expect(heatmapGrid({}, 2026, 1).weeks.every((week) => week.length === 7)).toBe(true);
  });

  it('ends on 31 December with empty cells after it', () => {
    const last = heatmapGrid({}, 2026, 1).weeks.at(-1);
    expect(last?.map((cell) => cell.date)).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      null,
      null,
      null,
    ]);
  });

  it('sets the levels by quartiles of the days with purchases', () => {
    const counts: Record<string, number> = {};
    [1, 1, 2, 3, 5, 8, 13, 21].forEach((count, index) => {
      counts[`2026-03-${String(index + 1).padStart(2, '0')}`] = count;
    });
    const levels = heatmapGrid(counts, 2026, 1)
      .weeks.flat()
      .filter((cell) => cell.count > 0)
      .map((cell) => cell.level);
    expect(levels).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it('uses min(count, 4) for fewer than four days with purchases', () => {
    const levels = heatmapGrid({ '2026-03-01': 1, '2026-03-02': 9, '2026-03-03': 3 }, 2026, 1)
      .weeks.flat()
      .filter((cell) => cell.count > 0)
      .map((cell) => cell.level);
    expect(levels).toEqual([1, 4, 3]);
  });
});

describe('productByMonth', () => {
  it('counts per month for the most bought products of the year', () => {
    const purchases = [
      bought('Milch', '2026-01-05', { foodId: 'milch' }),
      bought('Milch', '2026-01-19', { foodId: 'milch' }),
      bought('Milch', '2026-03-02', { foodId: 'milch' }),
      bought('Brot', '2026-03-03', { foodId: 'brot' }),
      bought('Salz', '2026-03-04', { foodId: 'salz' }),
      bought('Milch', '2025-12-30', { foodId: 'milch' }),
    ];
    const months = (counts: Record<number, number>): number[] =>
      Array.from({ length: 12 }, (_, index) => counts[index + 1] ?? 0);
    expect(productByMonth(purchases, 2026, 2)).toEqual([
      { key: 'food:milch', name: 'Milch', months: months({ 1: 2, 3: 1 }) },
      { key: 'food:brot', name: 'Brot', months: months({ 3: 1 }) },
    ]);
  });
});

describe('spendPerPeriod', () => {
  const purchases = [
    bought('A', '2026-11-02', { totalCents: 199 }),
    bought('B', '2026-11-08', { totalCents: 229 }),
    bought('C', '2026-11-08'),
    bought('D', '2026-11-09', { totalCents: 100 }),
    bought('E', '2026-12-01', { totalCents: 50 }),
  ];

  it('sums per week from Monday in whole cents and counts purchases without price', () => {
    const range = { from: '2026-11-02', to: '2026-11-15' };
    expect(spendPerPeriod(purchases, range, 'week', 1)).toEqual([
      { label: '2026-11-02', from: '2026-11-02', totalCents: 428, unknown: 1 },
      { label: '2026-11-09', from: '2026-11-09', totalCents: 100, unknown: 0 },
    ]);
  });

  it('starts the week on Sunday when asked to', () => {
    const range = { from: '2026-11-02', to: '2026-11-15' };
    expect(spendPerPeriod(purchases, range, 'week', 7).map((p) => [p.from, p.totalCents])).toEqual([
      ['2026-11-01', 199],
      ['2026-11-08', 329],
      ['2026-11-15', 0],
    ]);
  });

  it('sums per month and keeps months without purchases', () => {
    const range = { from: '2026-10-15', to: '2026-12-31' };
    expect(spendPerPeriod(purchases, range, 'month', 1)).toEqual([
      { label: '2026-10', from: '2026-10-01', totalCents: 0, unknown: 0 },
      { label: '2026-11', from: '2026-11-01', totalCents: 528, unknown: 1 },
      { label: '2026-12', from: '2026-12-01', totalCents: 50, unknown: 0 },
    ]);
  });
});

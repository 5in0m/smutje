// Tests reconcileLines with fixed lines, one case per row of the table in docs/PLAN.md, E18 (P58, ADR-074).
import { describe, expect, it } from 'vitest';
import type { ShoppingLine } from './schema.ts';
import { reconcileLines } from './shopping-reconcile.ts';
import { sortLines } from './shopping.ts';

const NOW = '2026-12-17T10:00:00.000Z';
const OLD = '2026-12-10T08:00:00.000Z';
const line = (key: string, extra: Partial<ShoppingLine> = {}): ShoppingLine => ({
  key,
  name: key,
  aisle: 'sonstiges',
  inPantry: false,
  manual: false,
  recipeIds: [],
  ...extra,
});
const milk = (extra: Partial<ShoppingLine> = {}): ShoppingLine =>
  line('milch|volume', {
    name: 'Milch',
    foodId: 'milch',
    amount: 1000,
    unit: 'ml',
    aisle: 'kuehlregal',
    ...extra,
  });
const KERZEN = 'name|kerzen|-';

function run(opts: {
  current?: ShoppingLine[];
  fresh?: ShoppingLine[];
  status?: [string, string][];
  rangeChanged?: boolean;
}) {
  return reconcileLines({
    current: opts.current ?? [],
    fresh: opts.fresh ?? [],
    status: new Map(opts.status ?? []),
    rangeChanged: opts.rangeChanged ?? false,
    now: NOW,
  });
}

describe('reconcileLines', () => {
  it('1: a new key is added with openedAt', () => {
    const r = run({ fresh: [milk()] });
    expect(r.diff.added).toEqual([milk({ openedAt: NOW })]);
    expect(r.lines).toEqual([milk({ openedAt: NOW })]);
    expect(r.resetKeys).toEqual([]);
  });

  it('2: an open line with the same fresh line is unchanged and keeps openedAt', () => {
    const r = run({ current: [milk({ openedAt: OLD })], fresh: [milk()] });
    expect(r.diff).toEqual({ added: [], reopened: [], changed: [], removed: [] });
    expect(r.lines[0]?.openedAt).toBe(OLD);
    expect(r.resetKeys).toEqual([]);
  });

  it('3: an open line with another amount is changed', () => {
    const r = run({ current: [milk({ openedAt: OLD })], fresh: [milk({ amount: 2000 })] });
    expect(r.diff.changed).toEqual([
      { before: milk({ openedAt: OLD }), after: milk({ amount: 2000, openedAt: OLD }) },
    ]);
  });

  it('4: an open plan line without a fresh line is removed with reset', () => {
    const r = run({ current: [milk()] });
    expect(r.diff.removed).toEqual([milk()]);
    expect(r.resetKeys).toEqual(['milch|volume']);
    expect(r.lines).toEqual([]);
  });

  it('5: an own open line stays', () => {
    const own = line(KERZEN, { manual: true, addedAt: OLD });
    const r = run({ current: [own] });
    expect(r.lines).toEqual([own]);
    expect(r.diff).toEqual({ added: [], reopened: [], changed: [], removed: [] });
    expect(r.resetKeys).toEqual([]);
  });

  it('6: an own line the plan needs gets the plan amount, stays manual and keeps addedAt', () => {
    const own = milk({ manual: true, addedAt: '2026-12-11T09:00:00.000Z' });
    const r = run({ current: [own], fresh: [milk({ amount: 500 })] });
    expect(r.lines).toEqual([{ ...own, amount: 500 }]);
    expect(r.diff.changed).toHaveLength(1);
  });

  it('7: a bought line without need stays in the same range', () => {
    const r = run({ current: [milk()], status: [['milch|volume', 'bought']] });
    expect(r.lines).toEqual([milk()]);
    expect(r.diff).toEqual({ added: [], reopened: [], changed: [], removed: [] });
    expect(r.resetKeys).toEqual([]);
  });

  it('8: a bought line needed again with another amount is open again', () => {
    const r = run({
      current: [milk()],
      fresh: [milk({ amount: 500 })],
      status: [['milch|volume', 'bought']],
    });
    expect(r.diff.reopened).toEqual([milk({ amount: 500, openedAt: NOW })]);
    expect(r.resetKeys).toEqual(['milch|volume']);
  });

  it('9: a bought line with the same fresh line stays bought', () => {
    const r = run({ current: [milk()], fresh: [milk()], status: [['milch|volume', 'bought']] });
    expect(r.diff).toEqual({ added: [], reopened: [], changed: [], removed: [] });
    expect(r.resetKeys).toEqual([]);
  });

  it('10: a bought line without a food stays bought, the amount is changed', () => {
    const grill = line('name|grillkohle|-', { amount: 1 });
    const r = run({
      current: [grill],
      fresh: [{ ...grill, amount: 2 }],
      status: [[grill.key, 'bought']],
    });
    expect(r.diff.reopened).toEqual([]);
    expect(r.diff.changed).toHaveLength(1);
    expect(r.resetKeys).toEqual([]);
  });

  it('11: a bought line the pantry covers stays bought', () => {
    const r = run({
      current: [milk()],
      fresh: [milk({ amount: 500, inPantry: true })],
      status: [['milch|volume', 'bought']],
    });
    expect(r.diff.reopened).toEqual([]);
    expect(r.diff.changed).toHaveLength(1);
    expect(r.resetKeys).toEqual([]);
  });

  it('12: a new range starts a bought line the plan needs anew', () => {
    const r = run({
      current: [milk()],
      fresh: [milk()],
      status: [['milch|volume', 'bought']],
      rangeChanged: true,
    });
    expect(r.diff.reopened).toHaveLength(1);
    expect(r.resetKeys).toEqual(['milch|volume']);
  });

  it('13: a new range drops a bought own line', () => {
    const own = line(KERZEN, { manual: true });
    const r = run({ current: [own], status: [[KERZEN, 'bought']], rangeChanged: true });
    expect(r.diff.removed).toEqual([own]);
    expect(r.resetKeys).toEqual([KERZEN]);
  });

  it('14: a new range drops a bought plan line without need', () => {
    const r = run({ current: [milk()], status: [['milch|volume', 'bought']], rangeChanged: true });
    expect(r.diff.removed).toEqual([milk()]);
    expect(r.resetKeys).toEqual(['milch|volume']);
  });

  it('15: a new range keeps an own open line', () => {
    const own = line(KERZEN, { manual: true });
    const r = run({ current: [own], rangeChanged: true });
    expect(r.lines).toEqual([own]);
    expect(r.resetKeys).toEqual([]);
  });

  it('16: a line in conflict stays with its events even in a new range', () => {
    const r = run({
      current: [milk()],
      status: [['milch|volume', 'conflict']],
      rangeChanged: true,
    });
    expect(r.lines).toEqual([milk()]);
    expect(r.resetKeys).toEqual([]);
  });

  it('17: a line in conflict takes the plan amount', () => {
    const r = run({
      current: [milk()],
      fresh: [milk({ amount: 2000 })],
      status: [['milch|volume', 'conflict']],
    });
    expect(r.diff.changed).toHaveLength(1);
    expect(r.resetKeys).toEqual([]);
  });

  it('18: a not-bought plan line goes without need and stays with it', () => {
    const status: [string, string][] = [['milch|volume', 'not-bought']];
    const gone = run({ current: [milk()], status });
    expect(gone.diff.removed).toEqual([milk()]);
    expect(gone.resetKeys).toEqual(['milch|volume']);
    const kept = run({ current: [milk()], fresh: [milk()], status });
    expect(kept.diff.removed).toEqual([]);
    expect(kept.resetKeys).toEqual([]);
  });

  it('19: a discarded line is treated like a bought one', () => {
    const r = run({
      current: [milk()],
      status: [['milch|volume', 'discarded']],
      rangeChanged: true,
    });
    expect(r.diff.removed).toEqual([milk()]);
  });

  it('20: finds a new, a changed and a removed line by key', () => {
    const r = run({
      current: [milk(), line('zwiebel|stueck', { foodId: 'zwiebel', amount: 3, unit: 'stueck' })],
      fresh: [milk({ amount: 2000 }), line('hefe|-', { foodId: 'hefe' })],
    });
    expect(r.diff.added.map((l) => l.key)).toEqual(['hefe|-']);
    expect(r.diff.changed.map((c) => c.after.key)).toEqual(['milch|volume']);
    expect(r.diff.removed.map((l) => l.key)).toEqual(['zwiebel|stueck']);
  });

  it('21: ignores the field order and openedAt', () => {
    const reordered = Object.fromEntries(
      Object.entries(milk({ openedAt: OLD })).reverse(),
    ) as ShoppingLine;
    const r = run({ current: [reordered], fresh: [milk()] });
    expect(r.diff.changed).toEqual([]);
  });

  it('22: the result is sorted', () => {
    const r = run({ current: [line(KERZEN, { manual: true })], fresh: [milk(), line('a|-')] });
    expect(r.lines).toEqual(sortLines(r.lines));
  });

  it('26: an open line with an own amount keeps it and remembers the new plan amount', () => {
    const r = run({
      current: [milk({ amount: 2000, planAmount: { amount: 1000, unit: 'ml' } })],
      fresh: [milk({ amount: 600 })],
    });
    expect(r.lines).toEqual([
      milk({ amount: 2000, unit: 'ml', planAmount: { amount: 600, unit: 'ml' } }),
    ]);
    expect(r.diff.changed).toEqual([]);
  });

  it('27: packs follow the own amount', () => {
    const pack = { amount: 500, unit: 'ml' } as const;
    const r = run({
      current: [milk({ amount: 2000, pack, packs: 2, planAmount: { amount: 1000, unit: 'ml' } })],
      fresh: [milk({ amount: 1000, pack, packs: 2 })],
    });
    expect(r.lines[0]).toMatchObject({ amount: 2000, packs: 4 });
  });

  it('25: a bought line with planAmount opens again with the plan amount', () => {
    const r = run({
      current: [milk({ amount: 2000, planAmount: { amount: 1000, unit: 'ml' } })],
      fresh: [milk({ amount: 600 })],
      status: [['milch|volume', 'bought']],
      rangeChanged: true,
    });
    expect(r.lines).toEqual([milk({ amount: 600, openedAt: NOW })]);
  });

  it('23: a line in conflict keeps its own amount', () => {
    const r = run({
      current: [milk({ amount: 2000, planAmount: { amount: 1000, unit: 'ml' } })],
      fresh: [milk({ amount: 600 })],
      status: [['milch|volume', 'conflict']],
    });
    expect(r.lines[0]).toMatchObject({ amount: 2000, planAmount: { amount: 600, unit: 'ml' } });
  });

  it('24: an open line with planAmount goes without a fresh line', () => {
    const own = milk({ amount: 2000, planAmount: { amount: 1000, unit: 'ml' } });
    const r = run({ current: [own] });
    expect(r.diff.removed).toEqual([own]);
    expect(r.resetKeys).toEqual(['milch|volume']);
  });
});

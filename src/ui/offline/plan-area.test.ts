// Tests the pure functions on the plan snapshot of the device: order like the server, replace, remove, entries of a day (ADR-017).
import { describe, expect, it } from 'vitest';
import type { PlanEntry } from '../../domain/model/schema.ts';
import { planSnapshot } from '../local/store-contract.ts';
import {
  entriesOn,
  planEntryOf,
  withPlanEntry,
  withoutPlanEntry,
  withOccasion,
  withoutOccasion,
  withoutTrip,
  withTrip,
} from './plan-area.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-0000000000${String(n)}`;
const entry = (n: number, date: string, mealId: string): PlanEntry => ({
  id: ID(n),
  date,
  mealId,
  text: `Gericht ${String(n)}`,
  persons: 2,
  cooked: false,
});
const order = (entries: { entry: PlanEntry }[]): string[] =>
  entries.map((e) => `${e.entry.date} ${e.entry.mealId}`);

describe('plan area', () => {
  it('finds an entry by id', () => {
    expect(planEntryOf(planSnapshot(1), ID(22))?.version).toBe(2);
    expect(planEntryOf(planSnapshot(1), ID(99))).toBeUndefined();
  });

  it('inserts in the order of date and meals of the settings, keeps seq and settings', () => {
    const before = planSnapshot(5);
    const after = withPlanEntry(before, entry(40, '2026-11-18', 'fruehstueck'), 1);
    expect(order(after.entries)).toEqual([
      '2026-11-17 abend',
      '2026-11-18 fruehstueck',
      '2026-11-18 mittag',
      '2026-11-18 abend',
    ]);
    expect(after.seq).toBe(5);
    expect(after.settings).toEqual(before.settings);
  });

  it('replaces a moved entry instead of adding it twice', () => {
    const moved = { ...entry(21, '2026-11-19', 'mittag') };
    const after = withPlanEntry(planSnapshot(1), moved, 2);
    expect(after.entries).toHaveLength(3);
    expect(order(after.entries)).toEqual([
      '2026-11-18 mittag',
      '2026-11-18 abend',
      '2026-11-19 mittag',
    ]);
  });

  it('removes an entry', () => {
    expect(withoutPlanEntry(planSnapshot(1), ID(21)).entries).toHaveLength(2);
  });

  it('gives the entries of a day and of one meal', () => {
    expect(entriesOn(planSnapshot(1), '2026-11-18').map((e) => e.id)).toEqual([ID(22), ID(23)]);
    expect(entriesOn(planSnapshot(1), '2026-11-18', 'abend').map((e) => e.id)).toEqual([ID(23)]);
    expect(entriesOn(planSnapshot(1), '2026-11-20')).toEqual([]);
  });
});

describe('shopping trips in the plan area (T1)', () => {
  const trip = (n: number, date: string) => ({
    id: `00000000-0000-4000-8000-00000000009${String(n)}`,
    date,
    time: '10:00',
    minutes: 60,
    repeatWeekly: true,
  });

  it('inserts by date, replaces by id and removes', () => {
    const one = withTrip(planSnapshot(1), trip(1, '2026-11-28'), 1);
    const two = withTrip(one, trip(2, '2026-11-21'), 1);
    expect(two.trips.map((t) => t.trip.id)).toEqual([trip(2, '').id, trip(1, '').id]);
    const changed = withTrip(two, { ...trip(1, '2026-11-14'), time: '09:00' }, 2);
    expect(changed.trips.map((t) => [t.trip.date, t.version])).toEqual([
      ['2026-11-14', 2],
      ['2026-11-21', 1],
    ]);
    expect(withoutTrip(changed, trip(2, '').id).trips).toHaveLength(1);
  });
});

describe('special days on the device (T3)', () => {
  const occasion = (n: number, date: string, title: string) => ({
    id: `00000000-0000-4000-8000-00000000030${String(n)}`,
    title,
    typeId: 'feier',
    date,
    repeat: 'once' as const,
  });

  it('keeps the order of the server and replaces by id', () => {
    const one = withOccasion(planSnapshot(1), occasion(1, '2026-12-12', 'Feier'), 1);
    const two = withOccasion(one, occasion(2, '2026-12-05', 'Zweite'), 1);
    expect(two.occasions.map((o) => o.occasion.title)).toEqual(['Zweite', 'Feier']);
    const changed = withOccasion(two, occasion(1, '2026-12-01', 'Erste'), 2);
    expect(changed.occasions.map((o) => [o.occasion.title, o.version])).toEqual([
      ['Erste', 2],
      ['Zweite', 1],
    ]);
    expect(withoutOccasion(changed, occasion(2, '', '').id).occasions).toHaveLength(1);
  });
});

// Tests the calendar items of the plan copy on the device with special days (T3).
import { describe, expect, it } from 'vitest';
import type { PlanSnapshot } from '../domain/contract/plan.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import { itemClass, occasionsOn, snapshotItems } from './plan-items.ts';

const snapshot: PlanSnapshot = {
  format: 1,
  seq: 1,
  settings: { ...defaultSettings, region: 'BY' },
  entries: [],
  invalid: 0,
  trips: [],
  occasions: [
    {
      occasion: {
        id: '00000000-0000-4000-8000-000000000001',
        title: 'Feier',
        typeId: 'feier',
        date: '2026-12-12',
        endDate: '2026-12-13',
        repeat: 'once',
      },
      version: 1,
    },
  ],
  birthdays: [
    {
      personId: '00000000-0000-4000-8000-000000000002',
      name: 'Erika',
      birthday: { month: 12, day: 15 },
    },
  ],
  feedEvents: [{ uid: 'f1', title: 'Zahnarzt', date: '2026-12-14', time: '09:00', repeat: 'once' }],
};

describe('snapshotItems', () => {
  it('shows own days, birthdays and holidays of the state', () => {
    const items = snapshotItems(snapshot, [], { from: '2026-12-01', to: '2026-12-31' });
    expect(occasionsOn(items, '2026-12-13').map((i) => i.title)).toEqual(['Advent', 'Feier']);
    expect(occasionsOn(items, '2026-12-15').map((i) => i.title)).toContain('Geburtstag Erika');
    const christmas = occasionsOn(items, '2026-12-25').find((i) => i.title === 'Weihnachten');
    expect(christmas && itemClass(christmas)).toBe('occasion holiday');
    const dentist = occasionsOn(items, '2026-12-14').find((i) => i.title === 'Zahnarzt');
    expect(dentist).toMatchObject({ time: '09:00', readOnly: true });
  });

  it('knows the holidays of Bavaria only with the state set', () => {
    const items = snapshotItems(snapshot, [], { from: '2026-01-06', to: '2026-01-06' });
    expect(items.map((i) => i.title)).toEqual(['Heilige Drei Könige']);
    const none = { ...snapshot, settings: defaultSettings };
    expect(snapshotItems(none, [], { from: '2026-01-06', to: '2026-01-06' })).toEqual([]);
  });
});

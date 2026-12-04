// Tests the free places of a range: meals Smutje does not plan and places with an entry stay out (P9, ADR-019).
import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../model/settings.ts';
import { freeSlots } from './free-slots.ts';

const settings = {
  meals: [
    { ...defaultSettings.meals[0], id: 'mittag', name: 'Mittag', planned: false },
    { ...defaultSettings.meals[0], id: 'abend', name: 'Abend', planned: true },
  ],
};

describe('freeSlots', () => {
  it('lists planned meals without an entry by date', () => {
    expect(
      freeSlots([{ date: '2026-11-24', mealId: 'abend' }], settings, '2026-11-23', '2026-11-25'),
    ).toEqual([
      { date: '2026-11-23', mealId: 'abend' },
      { date: '2026-11-25', mealId: 'abend' },
    ]);
  });

  it('is empty for a range that ends before it starts', () => {
    expect(freeSlots([], settings, '2026-11-25', '2026-11-24')).toEqual([]);
  });
});

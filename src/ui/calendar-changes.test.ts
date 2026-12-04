// Tests the texts of the changes from the calendar (T6).
import { describe, expect, it } from 'vitest';
import { canApply, kindText, shapeText, statusNote } from './calendar-changes.ts';
import { de } from './i18n/de.ts';

describe('calendar change texts', () => {
  it('writes day, time and title', () => {
    expect(shapeText({ date: '2026-12-03', time: '18:00', summary: 'Abend: Linsensuppe' })).toBe(
      'Do., 3. Dez., 18:00 · Abend: Linsensuppe',
    );
    expect(shapeText({ date: '2026-12-24', summary: '' })).toBe('Do., 24. Dez.');
  });

  it('names kind and status; only ok and recipe-to-text can be applied', () => {
    expect(kindText('move')).toBe(de.changes.move);
    expect(statusNote('ok')).toBeUndefined();
    expect(statusNote('read-only')).toBe(de.changes.readOnly);
    expect([
      canApply('ok'),
      canApply('recipe-to-text'),
      canApply('read-only'),
      canApply('changed-meanwhile'),
    ]).toEqual([true, true, false, false]);
  });
});

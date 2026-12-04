// Tests the date of today in the household's time zone, around midnight (T2, P13 „Heute auf dem Server“).
import { describe, expect, it } from 'vitest';
import { todayIn } from './data.ts';

describe('todayIn', () => {
  it('is already tomorrow in Berlin while UTC is still today', () => {
    const now = new Date('2026-12-24T23:30:00.000Z');
    expect(todayIn('Europe/Berlin', now)).toBe('2026-12-25');
    expect(todayIn('UTC', now)).toBe('2026-12-24');
  });
  it('is still yesterday in New York', () => {
    expect(todayIn('America/New_York', new Date('2026-12-25T03:00:00.000Z'))).toBe('2026-12-24');
  });
});

// Tests for „Vorgekocht“: keeping time by place, the dish as pantry item, and the plan states (J4, ADR-064).
import { describe, expect, it } from 'vitest';
import { isReady, preparedBestBefore, preparedItem, toCook } from './prepared.ts';

const keeping = { leftoverDays: 3, frozenDays: 120 };

describe('preparedBestBefore', () => {
  it('keeps frozen dishes frozenDays and others leftoverDays', () => {
    expect(preparedBestBefore('2026-12-03', 'tiefkuehler', keeping)).toBe('2027-04-02');
    expect(preparedBestBefore('2026-12-03', 'kuehlschrank', keeping)).toBe('2026-12-06');
    expect(preparedBestBefore('2026-12-03', 'vorratsschrank', keeping)).toBe('2026-12-06');
  });
});

describe('preparedItem', () => {
  const today = '2026-12-03';
  it('names the dish and counts the portions', () => {
    const item = preparedItem(
      { id: 'r1', title: 'Linsensuppe' },
      4,
      today,
      'kuehlschrank',
      keeping,
    );
    expect(item.name).toBe('Vorgekocht: Linsensuppe');
    expect(item.leftover).toEqual({ recipeId: 'r1', portions: 4 });
    expect(item.locationId).toBe('kuehlschrank');
    expect(item.bestBefore).toBe('2026-12-06');
  });
  it('cuts the name at 200 characters', () => {
    const item = preparedItem(
      { id: 'r1', title: 'x'.repeat(200) },
      1,
      today,
      'kuehlschrank',
      keeping,
    );
    expect(item.name).toHaveLength(200);
  });
});

describe('isReady and toCook', () => {
  const prepared = { takes: [] };
  it('tells the four states apart', () => {
    expect(toCook({ cooked: false, prepared: undefined })).toBe(true);
    expect(isReady({ cooked: false, prepared: undefined })).toBe(false);
    expect(toCook({ cooked: false, prepared })).toBe(false);
    expect(isReady({ cooked: false, prepared })).toBe(true);
    expect(toCook({ cooked: true, prepared })).toBe(false);
    expect(isReady({ cooked: true, prepared })).toBe(false);
    expect(toCook({ cooked: true, prepared: undefined })).toBe(false);
    expect(isReady({ cooked: true, prepared: undefined })).toBe(false);
  });
});

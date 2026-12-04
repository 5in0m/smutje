// Tests the plan facts per recipe with a fixed today (ARCHITECTURE.md §5, ADR-017).
import { describe, expect, it } from 'vitest';
import { lastCookedByRecipe, plannedRecipeIds, recipePlanInfo } from './recipe-plan.ts';
import type { PlanEntry } from './schema.ts';

const R1 = '00000000-0000-4000-8000-000000000001';
const R2 = '00000000-0000-4000-8000-000000000002';
const TODAY = '2026-11-24';

let n = 0;
const entry = (date: string, cooked: boolean, recipeId?: string): PlanEntry => ({
  id: `10000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  date,
  mealId: 'abendessen',
  ...(recipeId === undefined ? { text: 'Pizza bestellen' } : { recipeId }),
  persons: 2,
  cooked,
});

describe('recipePlanInfo', () => {
  it('keeps open entries from today on and the latest cooked date', () => {
    const entries = [
      entry('2026-11-20', true, R1),
      entry('2026-11-23', true, R1),
      entry('2026-11-25', false, R1),
      entry('2026-11-28', false, R1),
    ];
    const info = recipePlanInfo(entries, R1, TODAY);
    expect(info.upcoming.map((e) => e.date)).toEqual(['2026-11-25', '2026-11-28']);
    expect(info.lastCooked).toBe('2026-11-23');
  });

  it('counts an open entry of today as upcoming', () => {
    const info = recipePlanInfo([entry('2026-11-24', false, R1)], R1, TODAY);
    expect(info.upcoming).toHaveLength(1);
    expect(info.lastCooked).toBeUndefined();
  });

  it('ignores entries of other recipes and text entries', () => {
    const entries = [
      entry('2026-11-25', false),
      entry('2026-11-22', true),
      entry('2026-11-25', false, R2),
    ];
    expect(recipePlanInfo(entries, R1, TODAY)).toEqual({ upcoming: [] });
  });
});

describe('plannedRecipeIds', () => {
  it('leaves out recipes with only cooked or past entries, and text entries', () => {
    const entries = [
      entry('2026-11-25', false, R1),
      entry('2026-11-25', true, R2),
      entry('2026-11-20', false, R2),
      entry('2026-11-25', false),
    ];
    expect([...plannedRecipeIds(entries, TODAY)]).toEqual([R1]);
  });
});

describe('lastCookedByRecipe', () => {
  it('takes the latest cooked date per recipe and skips text entries', () => {
    const entries = [
      entry('2026-11-20', true, R1),
      entry('2026-11-23', true, R1),
      entry('2026-11-21', true),
      entry('2026-11-25', false, R2),
    ];
    expect([...lastCookedByRecipe(entries)]).toEqual([[R1, '2026-11-23']]);
  });
});

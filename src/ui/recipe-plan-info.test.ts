// Tests the labels of the plan info at a recipe (U5).
import { expect, it } from 'vitest';
import { cookedDateLabel, planDayLabel } from './recipe-plan-info.ts';

it('writes a plan day with weekday and meal', () => {
  expect(planDayLabel('2026-11-25', 'Abendessen')).toBe('Mi. 25.11. Abendessen');
  expect(planDayLabel('2026-11-25', '')).toBe('Mi. 25.11.');
});

it('writes the cooked date', () => {
  expect(cookedDateLabel('2026-11-12')).toBe('12.11.2026');
});

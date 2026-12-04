// The free places of a range: every day with each meal Smutje plans that has no entry yet; pure (P9, ADR-019).
import { addDays } from '../model/week.ts';
import type { PlanEntry, Settings } from '../model/schema.ts';

/** From `from` to `to` (both inclusive), by date and the order of the meals in the settings. */
export function freeSlots(
  plan: readonly Pick<PlanEntry, 'date' | 'mealId'>[],
  settings: Pick<Settings, 'meals'>,
  from: string,
  to: string,
): { date: string; mealId: string }[] {
  const taken = new Set(plan.map((entry) => `${entry.date}/${entry.mealId}`));
  const slots: { date: string; mealId: string }[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    for (const meal of settings.meals) {
      if (meal.planned && !taken.has(`${date}/${meal.id}`)) slots.push({ date, mealId: meal.id });
    }
  }
  return slots;
}

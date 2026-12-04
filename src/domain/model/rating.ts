// Minimum distance between two meals of a recipe by stars; the defaults are the household's weights (M2, M3, P9, ADR-018).
import { defaultPlanWeights, type PlanWeights } from './schema.ts';

/** The distances of `defaultPlanWeights`, by stars (none = no stars). */
export const DEFAULT_MIN_DAYS = {
  three: defaultPlanWeights.minDays3,
  two: defaultPlanWeights.minDays2,
  none: defaultPlanWeights.minDaysNone,
} as const;

/** The distance for the stars set (none = no stars), from the household's weights; shown in the field "Abstand". */
export function defaultMinDays(
  stars: 1 | 2 | 3 | undefined,
  weights: Pick<PlanWeights, 'minDays3' | 'minDays2' | 'minDaysNone'> = defaultPlanWeights,
): number {
  if (stars === 3) return weights.minDays3;
  if (stars === 2) return weights.minDays2;
  return weights.minDaysNone;
}

/** The largest distance `ratingSchema` accepts. */
export const MAX_MIN_DAYS = 365;

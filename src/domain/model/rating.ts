// Minimum distance between two meals of a recipe by rating: 👍 (stars 3) or none; 👎 and an old 2 count as none (M2, M3, P9, ADR-018, ADR-068).
import { defaultPlanWeights, type PlanWeights } from './schema.ts';

/** The distances of `defaultPlanWeights`: 👍 (three) and no rating (none). */
export const DEFAULT_MIN_DAYS = {
  three: defaultPlanWeights.minDays3,
  none: defaultPlanWeights.minDaysNone,
} as const;

/** The distance for the stars set, from the household's weights; shown in the field "Abstand". Only 3 (👍) has its own. */
export function defaultMinDays(
  stars: 1 | 2 | 3 | undefined,
  weights: Pick<PlanWeights, 'minDays3' | 'minDaysNone'> = defaultPlanWeights,
): number {
  return stars === 3 ? weights.minDays3 : weights.minDaysNone;
}

/** The largest distance `ratingSchema` accepts. */
export const MAX_MIN_DAYS = 365;

// Logic of the ratings section of a recipe: what a tap on a star does, and the field "Abstand" read as days (M2, P9).
import { MAX_MIN_DAYS } from '../domain/model/rating.ts';

export type Stars = 1 | 2 | 3;

/** A tap on the star that is already set removes the stars (`null`); any other tap sets it. */
export function nextStars(current: number | undefined, tapped: Stars): Stars | null {
  return current === tapped ? null : tapped;
}

/** The field as whole days from 0 to 365; an empty field is `null` (no distance); anything else is not ok. */
export function parseMinDays(text: string): { ok: true; value: number | null } | { ok: false } {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d{1,3}$/.test(trimmed)) return { ok: false };
  const value = Number(trimmed);
  return value <= MAX_MIN_DAYS ? { ok: true, value } : { ok: false };
}

/** The stars of a stored rating as 1 to 3; the schema only lets those through. */
export function starsOf(value: number | undefined): Stars | undefined {
  return value === 1 || value === 2 || value === 3 ? value : undefined;
}

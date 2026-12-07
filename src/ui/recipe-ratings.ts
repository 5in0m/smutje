// Logic of the ratings section of a recipe: what a tap on a thumb does, and the field "Abstand" read as days (M2, P9, ADR-068).
import { MAX_MIN_DAYS } from '../domain/model/rating.ts';

export type Thumb = 'up' | 'down';

const STARS_OF: Record<Thumb, 1 | 3> = { up: 3, down: 1 };

/** 👍 is stored as 3 stars, 👎 as 1; an old 2 and nothing are no thumb (ADR-068). */
export function thumbOf(stars: number | undefined): Thumb | undefined {
  return stars === 3 ? 'up' : stars === 1 ? 'down' : undefined;
}

/** The stars to send for a tap: the thumb that is already set is removed (`null`), any other is set. */
export function nextStars(current: Thumb | undefined, tapped: Thumb): 1 | 3 | null {
  return current === tapped ? null : STARS_OF[tapped];
}

/** The field as whole days from 0 to 365; an empty field is `null` (no distance); anything else is not ok. */
export function parseMinDays(text: string): { ok: true; value: number | null } | { ok: false } {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d{1,3}$/.test(trimmed)) return { ok: false };
  const value = Number(trimmed);
  return value <= MAX_MIN_DAYS ? { ok: true, value } : { ok: false };
}

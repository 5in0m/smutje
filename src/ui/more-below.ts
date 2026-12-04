// Whether the hint "more below" shows: only while its target lies below the visible area (step U13).

export function showMoreBelow(entry: { isIntersecting: boolean; top: number }): boolean {
  return !entry.isIntersecting && entry.top > 0;
}

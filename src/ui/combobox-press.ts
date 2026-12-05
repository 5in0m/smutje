// Decides whether a press on an option of a combobox is a tap that chooses it or a scroll (E14).

/** Finger movement in CSS pixels up to which a press still counts as a tap. */
export const TAP_SLOP_PX = 10;

export interface PressStart {
  optionIndex: number;
  x: number;
  y: number;
}

/** `true` when the press ended on the option it began on and moved at most TAP_SLOP_PX in each direction. */
export function isTap(
  start: PressStart | undefined,
  end: { optionIndex: number | undefined; x: number; y: number },
): boolean {
  if (start === undefined || end.optionIndex !== start.optionIndex) return false;
  return Math.abs(end.x - start.x) <= TAP_SLOP_PX && Math.abs(end.y - start.y) <= TAP_SLOP_PX;
}

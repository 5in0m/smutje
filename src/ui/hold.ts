// Long press on „Jetzt kochen“: how far the bar is filled and whether a press was a tap, a hold or cancelled by moving (P23, step U3).

/** A press this long opens „Gekocht“. */
export const HOLD_MS = 600;
/** Moving the finger farther than this cancels, so that the list still scrolls. */
export const HOLD_SLOP_PX = 10;

/** Share of the bar filled after `elapsedMs`, from 0 to 1. */
export function holdProgress(elapsedMs: number, holdMs = HOLD_MS): number {
  if (holdMs <= 0) return 1;
  return Math.min(1, Math.max(0, elapsedMs / holdMs));
}

/** Moved more than the slop: cancel; held long enough: hold; else a tap. */
export function holdOutcome(input: {
  elapsedMs: number;
  movedPx: number;
  holdMs?: number;
}): 'tap' | 'hold' | 'cancel' {
  if (input.movedPx > HOLD_SLOP_PX) return 'cancel';
  return input.elapsedMs >= (input.holdMs ?? HOLD_MS) ? 'hold' : 'tap';
}

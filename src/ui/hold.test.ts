// Tests the long press: fill of the bar and tap, hold or cancel (step U3).
import { describe, expect, it } from 'vitest';
import { HOLD_MS, HOLD_SLOP_PX, holdOutcome, holdProgress } from './hold.ts';

describe('holdProgress', () => {
  it('fills from 0 to 1 within 600 ms and stays at 1', () => {
    expect(HOLD_MS).toBe(600);
    expect(holdProgress(0)).toBe(0);
    expect(holdProgress(300)).toBe(0.5);
    expect(holdProgress(600)).toBe(1);
    expect(holdProgress(900)).toBe(1);
  });

  it('stays at 0 before the start and takes another length', () => {
    expect(holdProgress(-50)).toBe(0);
    expect(holdProgress(100, 200)).toBe(0.5);
  });
});

describe('holdOutcome', () => {
  it('tells a tap from a hold', () => {
    expect(holdOutcome({ elapsedMs: 200, movedPx: 0 })).toBe('tap');
    expect(holdOutcome({ elapsedMs: 599, movedPx: 0 })).toBe('tap');
    expect(holdOutcome({ elapsedMs: 600, movedPx: 0 })).toBe('hold');
  });

  it('cancels when the finger moves more than 10 px', () => {
    expect(HOLD_SLOP_PX).toBe(10);
    expect(holdOutcome({ elapsedMs: 700, movedPx: 15 })).toBe('cancel');
    expect(holdOutcome({ elapsedMs: 200, movedPx: 11 })).toBe('cancel');
    expect(holdOutcome({ elapsedMs: 700, movedPx: 10 })).toBe('hold');
  });
});

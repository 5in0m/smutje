// Tests the pure parts of the scanner: when a camera may be asked for, and that a code held in view counts once (ADR-026).
import { describe, expect, it } from 'vitest';
import { cameraPossible, FRAME_MS, REPEAT_MS, repeatFilter } from './scanner.ts';

describe('cameraPossible', () => {
  const getUserMedia = (): undefined => undefined;
  it('needs a secure context and getUserMedia', () => {
    expect(
      cameraPossible({ isSecureContext: true, navigator: { mediaDevices: { getUserMedia } } }),
    ).toBe(true);
    expect(
      cameraPossible({ isSecureContext: false, navigator: { mediaDevices: { getUserMedia } } }),
    ).toBe(false);
    expect(cameraPossible({ isSecureContext: true, navigator: {} })).toBe(false);
  });
});

describe('repeatFilter', () => {
  it('lets the same code through again only after the repeat time or another code', () => {
    let now = 0;
    const fresh = repeatFilter(() => now);
    expect(fresh('4006381333931')).toBe(true);
    now = REPEAT_MS - 1;
    expect(fresh('4006381333931')).toBe(false);
    now += REPEAT_MS;
    expect(fresh('4006381333931')).toBe(true);
    now += 1;
    expect(fresh('96385074')).toBe(true);
    expect(fresh('4006381333931')).toBe(true);
  });

  it('reads at most 5 frames a second', () => {
    expect(1000 / FRAME_MS).toBeLessThanOrEqual(5);
  });
});

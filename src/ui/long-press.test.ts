// Tests for the context-menu rule of the long press (step E13, ADR-050).
import { describe, expect, it } from 'vitest';
import { contextMenuActs } from './long-press.ts';

describe('contextMenuActs', () => {
  it('acts for a mouse and without a recent pointer', () => {
    expect(contextMenuActs({ lastPointer: 'mouse', sinceDownMs: 0 })).toBe(true);
    expect(contextMenuActs({ lastPointer: undefined, sinceDownMs: 0 })).toBe(true);
  });
  it('ignores the menu right after a finger or pen, takes it later', () => {
    expect(contextMenuActs({ lastPointer: 'touch', sinceDownMs: 300 })).toBe(false);
    expect(contextMenuActs({ lastPointer: 'touch', sinceDownMs: 2000 })).toBe(true);
    expect(contextMenuActs({ lastPointer: 'pen', sinceDownMs: 100 })).toBe(false);
  });
});

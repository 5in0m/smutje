// Tests the server-wide call limit with an invented clock (ADR-027).
import { describe, expect, it } from 'vitest';
import { createRateLimit } from './rate-limit.ts';

describe('createRateLimit', () => {
  it('allows one call per second and 15 per minute', () => {
    let clock = 0;
    const limit = createRateLimit({ perSecond: 1, perMinute: 15, now: () => clock });
    expect(limit.take()).toBe(true);
    clock = 999;
    expect(limit.take()).toBe(false);
    clock = 1000;
    expect(limit.take()).toBe(true);
    for (let i = 2; i < 15; i += 1) {
      clock = i * 1000;
      expect(limit.take()).toBe(true);
    }
    clock = 15_000;
    expect(limit.take()).toBe(false);
    clock = 60_000;
    expect(limit.take()).toBe(true);
  });
});

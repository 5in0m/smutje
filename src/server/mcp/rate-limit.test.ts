// Tests the limit of 60 calls a minute per key with an invented clock (ADR-036).
import { expect, it } from 'vitest';
import { createRateLimit } from './rate-limit.ts';

const T0 = 1_000_000;

it('lets 60 calls in 59 s through, refuses the 61st, and lets through again after 60 s', () => {
  const limit = createRateLimit({ max: 60, windowMs: 60_000 });
  for (let n = 0; n < 60; n += 1) {
    expect(limit.take('a', T0 + n * 983)).toEqual({ ok: true });
  }
  const refused = limit.take('a', T0 + 59_000);
  expect(refused.ok).toBe(false);
  expect(refused.ok ? 0 : refused.retryAfterS).toBeGreaterThan(0);
  expect(limit.take('a', T0 + 60_000)).toEqual({ ok: true });
});

it('counts two keys apart', () => {
  const limit = createRateLimit({ max: 2, windowMs: 60_000 });
  expect(limit.take('a', T0)).toEqual({ ok: true });
  expect(limit.take('a', T0)).toEqual({ ok: true });
  expect(limit.take('a', T0)).toEqual({ ok: false, retryAfterS: 60 });
  expect(limit.take('b', T0)).toEqual({ ok: true });
});

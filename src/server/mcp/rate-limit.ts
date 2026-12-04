// Calls per key in a sliding window, counted in the memory of the server; the clock comes in from outside (ADR-036).

export type TakeResult = { ok: true } | { ok: false; retryAfterS: number };

export interface KeyRateLimit {
  /** Counts the call and says yes, or says no with the seconds to wait and counts nothing. */
  take(keyId: string, nowMs: number): TakeResult;
}

export function createRateLimit(options: { max: number; windowMs: number }): KeyRateLimit {
  const { max, windowMs } = options;
  const calls = new Map<string, number[]>();
  return {
    take(keyId, nowMs) {
      // Forget keys whose calls are all old, so the map does not grow with revoked keys.
      for (const [id, times] of calls) {
        if (times.every((t) => nowMs - t >= windowMs)) calls.delete(id);
      }
      const recent = (calls.get(keyId) ?? []).filter((t) => nowMs - t < windowMs);
      const oldest = recent[0];
      if (recent.length >= max && oldest !== undefined) {
        return {
          ok: false,
          retryAfterS: Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000)),
        };
      }
      recent.push(nowMs);
      calls.set(keyId, recent);
      return { ok: true };
    },
  };
}

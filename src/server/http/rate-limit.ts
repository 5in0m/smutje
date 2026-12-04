// A limit of calls for the whole server, with an invented clock in tests; Open Food Facts: at most 1 per second
// and 15 per minute (ADR-027).
export interface RateLimit {
  /** Counts the call and says yes, or says no and counts nothing. */
  take(): boolean;
}

export function createRateLimit(options: {
  perSecond: number;
  perMinute: number;
  now: () => number;
}): RateLimit {
  const { perSecond, perMinute, now } = options;
  let calls: number[] = [];
  return {
    take() {
      const at = now();
      calls = calls.filter((t) => at - t < 60_000);
      const lastSecond = calls.filter((t) => at - t < 1000).length;
      if (lastSecond >= perSecond || calls.length >= perMinute) return false;
      calls.push(at);
      return true;
    },
  };
}

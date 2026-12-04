// Chooses the next PDF for a collection session; pure, the clock comes in as a parameter (ADR-010).
export interface SourceState {
  name: string;
  done: boolean;
  lock?: { session: string; at: string };
  sections: { from: number; to: number }[];
}

export interface NextPick {
  name: string;
  resumeFromPage: number;
  takeover: boolean;
}

const HOUR_MS = 3_600_000;

function resumeFrom(source: SourceState): number {
  return source.sections.reduce((max, section) => Math.max(max, section.to), 0) + 1;
}

/** Own lock first, then a source without lock, then a stale lock (older than `staleHours`). */
export function pickNext(
  sources: readonly SourceState[],
  session: string,
  now: string,
  staleHours = 6,
): NextPick | undefined {
  const open = sources
    .filter((source) => !source.done)
    .sort((a, b) => a.name.localeCompare(b.name));
  const pick = (source: SourceState | undefined, takeover: boolean): NextPick | undefined =>
    source === undefined
      ? undefined
      : { name: source.name, resumeFromPage: resumeFrom(source), takeover };
  const own = open.find((source) => source.lock?.session === session);
  if (own !== undefined) return pick(own, false);
  const free = open.find((source) => source.lock === undefined);
  if (free !== undefined) return pick(free, false);
  const limit = Date.parse(now) - staleHours * HOUR_MS;
  const stale = open.find(
    (source) => source.lock !== undefined && Date.parse(source.lock.at) < limit,
  );
  return pick(stale, true);
}

/** Candidates in the order a session should try them (a lost race moves on to the next one). */
export function orderCandidates(
  sources: readonly SourceState[],
  session: string,
  now: string,
  staleHours = 6,
): NextPick[] {
  const picks: NextPick[] = [];
  let rest = [...sources];
  for (;;) {
    const next = pickNext(rest, session, now, staleHours);
    if (next === undefined) return picks;
    picks.push(next);
    rest = rest.map((source) => (source.name === next.name ? { ...source, done: true } : source));
  }
}

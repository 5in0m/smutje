// Month rules of a food: season only within available months, and a short text for a set of months (ADR-022).

export type Months = { available: number[]; season: number[] };

function sorted(months: Iterable<number>): number[] {
  return [...new Set(months)].sort((a, b) => a - b);
}

/** Removing an available month also removes it from season; the last available month cannot be removed. */
export function toggleAvailable(m: Months, month: number): Months | 'last-month' {
  if (!m.available.includes(month)) {
    return { available: sorted([...m.available, month]), season: sorted(m.season) };
  }
  const available = m.available.filter((x) => x !== month);
  if (available.length === 0) return 'last-month';
  return { available: sorted(available), season: sorted(m.season.filter((x) => x !== month)) };
}

/** Adding a season month also adds it to available; removing only removes it from season. */
export function toggleSeason(m: Months, month: number): Months {
  if (m.season.includes(month)) {
    return { available: sorted(m.available), season: sorted(m.season.filter((x) => x !== month)) };
  }
  return { available: sorted([...m.available, month]), season: sorted([...m.season, month]) };
}

/**
 * „Mai bis Juli“, „Nov. bis Feb.“; 'all' for 12 months, 'none' for none. Typed as `string`:
 * `string | 'all' | 'none'` is the same type, and the lint rule refuses the redundant members.
 */
export function monthsText(months: readonly number[], names: readonly string[]): string {
  const list = sorted(months.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12));
  if (list.length === 0) return 'none';
  if (list.length === 12) return 'all';
  const runs: number[][] = [];
  for (const month of list) {
    const last = runs.at(-1);
    if (last !== undefined && last.at(-1) === month - 1) last.push(month);
    else runs.push([month]);
  }
  // A run ending in December continues with one starting in January.
  const first = runs[0];
  const final = runs.at(-1);
  if (runs.length > 1 && first?.[0] === 1 && final?.at(-1) === 12) {
    runs.shift();
    final.push(...first);
  }
  const name = (month: number | undefined): string => names[(month ?? 1) - 1] ?? String(month);
  return runs
    .map((run) => (run.length === 1 ? name(run[0]) : `${name(run[0])} bis ${name(run.at(-1))}`))
    .join(', ');
}

// Which locations of the pantry list are open: closed ones are kept per device, a search opens all (step U12).

/** A search shows every match, so every location is open while the query is not empty. */
export function isGroupOpen(id: string, closed: readonly string[], query: string): boolean {
  return query.trim() !== '' || !closed.includes(id);
}

/** Toggles one location; returns a new, sorted list without duplicates. */
export function toggleClosed(closed: readonly string[], id: string, open: boolean): string[] {
  const rest = closed.filter((entry) => entry !== id);
  return [...new Set(open ? rest : [...rest, id])].sort();
}

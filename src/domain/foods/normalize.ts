// Normalizes free ingredient text for catalog lookup (ADR-009).

/** Lower-cases, drops bracketed parts and punctuation, keeps letters and hyphens, collapses whitespace. */
export function normalizeName(text: string): string {
  return text
    .toLocaleLowerCase('de-DE')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

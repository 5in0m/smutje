// An id from a name, for meals, storage places and later own foods (ARCHITECTURE.md §6, ADR-008).

const MAX_LENGTH = 40;
const REPLACEMENTS: Readonly<Record<string, string>> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

function base(name: string): string {
  return name
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => REPLACEMENTS[letter] ?? '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_LENGTH + 1)
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_LENGTH)
    .replace(/-+$/, '');
}

/** Lowercase; ä→ae, ö→oe, ü→ue, ß→ss; every other run of non [a-z0-9] → '-'; trimmed; at most 40 chars; empty → fallback; collision → '-2', '-3', … */
export function slugFromName(name: string, taken: ReadonlySet<string>, fallback: string): string {
  const slug = base(name) || fallback;
  if (!taken.has(slug)) return slug;
  for (let n = 2; ; n += 1) {
    const candidate = `${slug}-${String(n)}`;
    if (!taken.has(candidate)) return candidate;
  }
}

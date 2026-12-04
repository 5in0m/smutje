// The ticks of the cook mode on this device: one session per plan entry or recipe, newest first, at most 5 (P23, ADR-045).
import type { CookSession } from './local/store.ts';

/** How many sessions a device keeps. */
export const MAX_SESSIONS = 5;

export type CookSource = { kind: 'entry'; id: string } | { kind: 'recipe'; id: string };

/** `eintrag:<id>` or `rezept:<id>`. */
export function sessionKey(source: CookSource): string {
  return `${source.kind === 'entry' ? 'eintrag' : 'rezept'}:${source.id}`;
}

export function sessionOf(
  sessions: readonly CookSession[] | undefined,
  key: string,
): CookSession | undefined {
  return sessions?.find((session) => session.key === key);
}

/** Puts `next` first, replacing the one with the same key; keeps at most `MAX_SESSIONS`. */
export function withSession(
  sessions: readonly CookSession[] | undefined,
  next: CookSession,
): CookSession[] {
  const others = (sessions ?? []).filter((session) => session.key !== next.key);
  return [next, ...others].slice(0, MAX_SESSIONS);
}

/** Ticks the ingredient at `index`, or unticks it; the indexes stay sorted. */
export function toggled(session: CookSession, index: number): CookSession {
  const checked = session.checked.includes(index)
    ? session.checked.filter((value) => value !== index)
    : [...session.checked, index].sort((a, b) => a - b);
  return { ...session, checked };
}

export function withoutSession(
  sessions: readonly CookSession[] | undefined,
  key: string,
): CookSession[] {
  return (sessions ?? []).filter((session) => session.key !== key);
}

// Tests the ticks of the cook mode on the device (P23, ADR-045).
import { describe, expect, it } from 'vitest';
import {
  MAX_SESSIONS,
  sessionKey,
  sessionOf,
  toggled,
  withoutSession,
  withSession,
} from './cook-session.ts';
import type { CookSession } from './local/store.ts';

const at = '2026-11-24T18:00:00.000Z';
const session = (key: string, checked: number[] = []): CookSession => ({
  key,
  checked,
  startedAt: at,
});

describe('sessionKey', () => {
  it('names entry and recipe apart', () => {
    expect(sessionKey({ kind: 'entry', id: 'a' })).toBe('eintrag:a');
    expect(sessionKey({ kind: 'recipe', id: 'a' })).toBe('rezept:a');
  });
});

describe('withSession', () => {
  it('puts the newest first and replaces the same key', () => {
    const first = withSession(undefined, session('rezept:a'));
    const second = withSession(first, session('rezept:b'));
    const again = withSession(second, session('rezept:a', [1]));
    expect(again.map((s) => s.key)).toEqual(['rezept:a', 'rezept:b']);
    expect(sessionOf(again, 'rezept:a')?.checked).toEqual([1]);
  });

  it(`keeps at most ${String(MAX_SESSIONS)}`, () => {
    let sessions: CookSession[] = [];
    for (let i = 0; i < 7; i += 1) sessions = withSession(sessions, session(`rezept:${String(i)}`));
    expect(sessions.map((s) => s.key)).toEqual([
      'rezept:6',
      'rezept:5',
      'rezept:4',
      'rezept:3',
      'rezept:2',
    ]);
  });
});

describe('toggled', () => {
  it('ticks sorted and unticks again', () => {
    const ticked = toggled(toggled(session('eintrag:x'), 3), 1);
    expect(ticked.checked).toEqual([1, 3]);
    expect(toggled(ticked, 3).checked).toEqual([1]);
    expect(toggled(toggled(ticked, 0), 0)).toEqual(ticked);
  });
});

describe('withoutSession and sessionOf', () => {
  it('removes only the given key', () => {
    const sessions = [session('rezept:a'), session('eintrag:b')];
    expect(withoutSession(sessions, 'rezept:a')).toEqual([session('eintrag:b')]);
    expect(withoutSession(undefined, 'rezept:a')).toEqual([]);
    expect(sessionOf(undefined, 'rezept:a')).toBeUndefined();
  });
});

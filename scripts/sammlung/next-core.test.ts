// Tests of the choice of the next PDF (ADR-010).
import { describe, expect, it } from 'vitest';
import { orderCandidates, pickNext, type SourceState } from './next-core.ts';

const now = '2026-11-19T12:00:00Z';
const source = (name: string, extra: Partial<SourceState> = {}): SourceState => ({
  name,
  done: false,
  sections: [],
  ...extra,
});

describe('pickNext', () => {
  it('skips a finished source', () => {
    expect(pickNext([source('a', { done: true }), source('b')], 's1', now)?.name).toBe('b');
  });

  it('skips a fresh foreign lock', () => {
    const locked = source('a', { lock: { session: 'x', at: '2026-11-19T11:00:00Z' } });
    expect(pickNext([locked, source('b')], 's1', now)?.name).toBe('b');
    expect(pickNext([locked], 's1', now)).toBeUndefined();
  });

  it('takes over a lock older than 6 hours', () => {
    const stale = source('a', { lock: { session: 'x', at: '2026-11-19T05:00:00Z' } });
    expect(pickNext([stale], 's1', now)).toEqual({ name: 'a', resumeFromPage: 1, takeover: true });
  });

  it('prefers the own lock', () => {
    const own = source('b', { lock: { session: 's1', at: '2026-11-19T11:00:00Z' } });
    expect(pickNext([source('a'), own], 's1', now)).toEqual({
      name: 'b',
      resumeFromPage: 1,
      takeover: false,
    });
  });

  it('resumes after the last section', () => {
    const partly = source('a', {
      sections: [
        { from: 1, to: 20 },
        { from: 21, to: 40 },
      ],
    });
    expect(pickNext([partly], 's1', now)?.resumeFromPage).toBe(41);
  });

  it('returns undefined when everything is done', () => {
    expect(pickNext([source('a', { done: true })], 's1', now)).toBeUndefined();
  });
});

describe('orderCandidates', () => {
  it('lists all usable sources in order', () => {
    expect(orderCandidates([source('b'), source('a')], 's1', now).map((p) => p.name)).toEqual([
      'a',
      'b',
    ]);
  });
});

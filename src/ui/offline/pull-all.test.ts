// Tests "Alles abgleichen": order, stop at the first failure, no pull after a failed send (ADR-017, step U15).
import { describe, expect, it, vi } from 'vitest';
import type { SyncArea } from '../../domain/offline/news.ts';
import { pullAll, pullFailureText } from './pull-all.ts';
import type { PullResult } from './sync.ts';

const areas: SyncArea[] = ['recipes', 'pantry', 'plan'];
const ok: PullResult = { ok: true, count: 1 };

describe('pullAll', () => {
  it('pulls every area in order when everything works', async () => {
    const onPull = vi.fn<(area: SyncArea) => Promise<PullResult>>(() => Promise.resolve(ok));
    const result = await pullAll(areas, onPull, () => Promise.resolve(true));
    expect(result).toEqual({ ok: true });
    expect(onPull.mock.calls.map((call) => call[0])).toEqual(['recipes', 'pantry', 'plan']);
  });

  it('pulls nothing when sending the waiting baskets fails', async () => {
    const onPull = vi.fn<(area: SyncArea) => Promise<PullResult>>(() => Promise.resolve(ok));
    const result = await pullAll(areas, onPull, () => Promise.resolve(false));
    expect(result).toEqual({ ok: false, reason: 'send' });
    expect(onPull).not.toHaveBeenCalled();
  });

  it('stops at the first failing area and returns its result', async () => {
    const onPull = vi.fn((area: SyncArea): Promise<PullResult> =>
      Promise.resolve(area === 'pantry' ? { ok: false, reason: 'network' } : ok),
    );
    const result = await pullAll(areas, onPull);
    expect(result).toEqual({ ok: false, reason: 'network' });
    expect(onPull.mock.calls.map((call) => call[0])).toEqual(['recipes', 'pantry']);
  });
});

describe('pullFailureText', () => {
  it('fills the status into a server failure', () => {
    expect(pullFailureText({ ok: false, reason: 'server', status: 503 })).toContain('503');
  });

  it('gives the network text without a status', () => {
    expect(pullFailureText({ ok: false, reason: 'network' })).toContain('Keine Verbindung');
  });
});

// Tests the quiet check and pulling an area with a made-up clock and made-up answers (ADR-017).
import { describe, expect, it } from 'vitest';
import type { ChangesResponse } from '../../domain/contract/recipes.ts';
import type { SyncArea } from '../../domain/offline/news.ts';
import type { ApiResult } from '../api/client.ts';
import {
  pantryArea,
  pantrySnapshot,
  planArea,
  planSnapshot,
  recipesArea,
  shoppingArea,
  shoppingSnapshot,
  snapshot,
} from '../local/store-contract.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import {
  areaCount,
  CHANGES_PAGE,
  OWN_TX_KEEP,
  POLL_INTERVAL_MS,
  POLL_TIMEOUT_MS,
  PULL_TIMEOUT_MS,
  pullArea,
  rememberOwnTx,
  startPolling,
  type GetJson,
  type News,
} from './sync.ts';

const NOW = '2026-11-20T13:00:00.000Z';

/** A clock that only moves when the test says so. */
function fakeClock() {
  let now = 0;
  const timers: { ms: number; run: () => void; due: number; repeat: boolean }[] = [];
  const add = (ms: number, run: () => void, repeat: boolean) => {
    const timer = { ms, run, due: now + ms, repeat };
    timers.push(timer);
    return () => {
      const index = timers.indexOf(timer);
      if (index >= 0) timers.splice(index, 1);
    };
  };
  return {
    every: (ms: number, run: () => void) => add(ms, run, true),
    after: (ms: number, run: () => void) => add(ms, run, false),
    advance(ms: number) {
      now += ms;
      for (const timer of [...timers]) {
        while (timer.due <= now && timers.includes(timer)) {
          if (timer.repeat) timer.due += timer.ms;
          else timers.splice(timers.indexOf(timer), 1);
          timer.run();
        }
      }
    },
  };
}

/** Waits until all pending promises have settled. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const change = (seq: number, tx: number, id = `r${String(seq)}`) => ({
  seq,
  tx,
  kind: 'recipe',
  id,
  command: 'update-recipe',
  at: NOW,
  by: 'crew',
});

const fullPage = (from: number): ChangesResponse => ({
  lastSeq: from + CHANGES_PAGE,
  changes: Array.from({ length: CHANGES_PAGE }, (_, i) => change(from + i + 1, 1000 + from + i)),
});

interface PollOptions {
  answer?: (since: number) => Promise<ChangesResponse | undefined>;
  since?: Partial<Record<SyncArea, number>>;
  ownTx?: number[];
}

function setupPolling(options: PollOptions = {}) {
  const clock = fakeClock();
  const calls: number[] = [];
  const events: string[] = [];
  const news: { news: News; complete: boolean }[] = [];
  let visible = true;
  let online = true;
  let showListener: (() => void) | undefined;
  let onlineListener: (() => void) | undefined;
  const stop = startPolling({
    fetchChanges: (since) => {
      calls.push(since);
      return options.answer?.(since) ?? Promise.resolve({ lastSeq: since, changes: [] });
    },
    readSince: () => Promise.resolve(options.since ?? { recipes: 10 }),
    readOwnTx: () => Promise.resolve(options.ownTx ?? []),
    every: clock.every,
    after: clock.after,
    onVisible: (run) => {
      showListener = run;
      return () => (showListener = undefined);
    },
    onOnline: (run) => {
      onlineListener = run;
      return () => (onlineListener = undefined);
    },
    isVisible: () => visible,
    isOnline: () => online,
    now: () => NOW,
    onContact: (at) => events.push(`contact ${at}`),
    onNews: (value, complete) => {
      events.push('news');
      news.push({ news: value, complete });
    },
    onUnreachable: () => events.push('unreachable'),
  });
  return {
    clock,
    calls,
    events,
    news,
    stop,
    hide: () => (visible = false),
    show: () => {
      visible = true;
      showListener?.();
    },
    goOffline: () => (online = false),
    goOnline: () => {
      online = true;
      onlineListener?.();
    },
  };
}

describe('startPolling', () => {
  it('asks only after 60 s, then every 60 s', async () => {
    const run = setupPolling();
    await settle();
    run.clock.advance(POLL_INTERVAL_MS - 1);
    await settle();
    expect(run.calls).toEqual([]);
    run.clock.advance(1);
    await settle();
    expect(run.calls).toEqual([10]);
    run.clock.advance(POLL_INTERVAL_MS);
    await settle();
    expect(run.calls).toEqual([10, 10]);
    run.stop();
  });

  it('does not ask while hidden or offline, and asks at once when the network returns', async () => {
    const run = setupPolling();
    run.hide();
    run.clock.advance(POLL_INTERVAL_MS);
    await settle();
    run.goOffline();
    run.show();
    run.clock.advance(POLL_INTERVAL_MS);
    await settle();
    expect(run.calls).toEqual([]);
    run.goOnline();
    await settle();
    expect(run.calls).toEqual([10]);
    run.stop();
  });

  it('asks when the page becomes visible again', async () => {
    const run = setupPolling();
    run.show();
    await settle();
    expect(run.calls).toEqual([10]);
    run.stop();
  });

  it('does not ask while no area is synced', async () => {
    const run = setupPolling({ since: {} });
    run.clock.advance(POLL_INTERVAL_MS);
    await settle();
    run.goOnline();
    await settle();
    expect(run.calls).toEqual([]);
    expect(run.events).toEqual([]);
    run.stop();
  });

  it('asks from the smallest seq of the synced areas', async () => {
    const run = setupPolling({ since: { recipes: 40, plan: 12 } });
    run.goOnline();
    await settle();
    expect(run.calls).toEqual([12]);
    run.stop();
  });

  it('reads at most 3 full pages and then says it is not complete', async () => {
    const run = setupPolling({ answer: (since) => Promise.resolve(fullPage(since)) });
    run.goOnline();
    await settle();
    expect(run.calls).toEqual([10, 10 + CHANGES_PAGE, 10 + 2 * CHANGES_PAGE]);
    expect(run.news[0]?.complete).toBe(false);
    expect(run.news[0]?.news.recipes.count).toBe(3 * CHANGES_PAGE);
    run.stop();
  });

  it('reports news without the own commands, after the contact', async () => {
    const run = setupPolling({
      ownTx: [7],
      answer: () =>
        Promise.resolve({ lastSeq: 13, changes: [change(11, 7), change(12, 8), change(13, 9)] }),
    });
    run.goOnline();
    await settle();
    expect(run.events).toEqual([`contact ${NOW}`, 'news']);
    expect(run.news[0]).toEqual({
      news: {
        recipes: { count: 2, ids: ['r12', 'r13'] },
        plan: { count: 0, ids: [] },
        shopping: { count: 0, ids: [] },
        pantry: { count: 0, ids: [] },
      },
      complete: true,
    });
    run.stop();
  });

  it('calls a fresh database not complete', async () => {
    const run = setupPolling({ answer: () => Promise.resolve({ lastSeq: 2, changes: [] }) });
    run.goOnline();
    await settle();
    expect(run.news[0]?.complete).toBe(false);
    run.stop();
  });

  it('only reports unreachable when the check fails', async () => {
    const run = setupPolling({ answer: () => Promise.resolve(undefined) });
    run.goOnline();
    await settle();
    expect(run.events).toEqual(['unreachable']);
    run.stop();
  });

  it('gives up after 5 s and only reports unreachable', async () => {
    const run = setupPolling({ answer: () => new Promise(() => undefined) });
    run.goOnline();
    await settle();
    run.clock.advance(POLL_TIMEOUT_MS);
    await settle();
    expect(run.events).toEqual(['unreachable']);
    run.stop();
  });
});

describe('pullArea', () => {
  /** A made-up GET that answers `result` for the snapshot and records its path. */
  function setupPull(answer: () => Promise<ApiResult<unknown>>) {
    const clock = fakeClock();
    const store = createMemoryStore(() => 'device-1');
    const paths: string[] = [];
    const get: GetJson = (path) => {
      paths.push(path);
      return answer() as never;
    };
    const deps = { get, store, after: clock.after, now: () => NOW };
    return { clock, store, paths, deps };
  }

  it('stores the checked snapshot as a whole, then the contact', async () => {
    const run = setupPull(() => Promise.resolve({ ok: true, value: snapshot(42) }));
    expect(await pullArea('recipes', run.deps)).toEqual({ ok: true, count: 0 });
    expect(run.paths).toEqual(['/api/sync/recipes', '/api/favorites']);
    expect(await run.store.readArea('recipes')).toEqual({
      area: 'recipes',
      seq: 42,
      pulledAt: NOW,
      data: snapshot(42),
    });
    expect((await run.store.readMeta()).lastContact).toBe(NOW);
  });

  const FAVORITES = [
    {
      recipeId: '00000000-0000-4000-8000-000000000071',
      people: [
        {
          id: '00000000-0000-4000-8000-000000000072',
          name: 'Anna',
          heart: true,
          threeStars: false,
        },
      ],
    },
  ];

  it('brings the favorites along with the recipes (U6)', async () => {
    const run = setupPull(() => Promise.resolve({ ok: true, value: snapshot(42) }));
    run.deps.get = (path) => {
      run.paths.push(path);
      const value = path === '/api/favorites' ? { recipes: FAVORITES } : snapshot(42);
      return Promise.resolve({ ok: true, value }) as never;
    };
    expect(await pullArea('recipes', run.deps)).toEqual({ ok: true, count: 0 });
    expect((await run.store.readMeta()).favorites).toEqual(FAVORITES);
  });

  it('keeps the favorites of the last pull when they cannot be read (U6)', async () => {
    const run = setupPull(() => Promise.resolve({ ok: true, value: snapshot(42) }));
    await run.store.writeMeta({ favorites: FAVORITES });
    run.deps.get = (path) => {
      run.paths.push(path);
      return Promise.resolve(
        path === '/api/favorites'
          ? { ok: false, status: 500, error: 'unknown' }
          : { ok: true, value: snapshot(42) },
      ) as never;
    };
    expect(await pullArea('recipes', run.deps)).toEqual({ ok: true, count: 0 });
    expect((await run.store.readMeta()).favorites).toEqual(FAVORITES);
    expect((await run.store.readArea('recipes'))?.seq).toBe(42);
  });

  it('pulls the pantry from its own address and counts its items', async () => {
    const run = setupPull(() => Promise.resolve({ ok: true, value: pantrySnapshot(43) }));
    expect(await pullArea('pantry', run.deps)).toEqual({ ok: true, count: 2 });
    expect(run.paths).toEqual(['/api/sync/pantry']);
    expect(await run.store.readArea('pantry')).toEqual(pantryArea(43));
  });

  it('pulls the plan from its own address and counts its entries', async () => {
    const run = setupPull(() => Promise.resolve({ ok: true, value: planSnapshot(44) }));
    expect(await pullArea('plan', run.deps)).toEqual({ ok: true, count: 3 });
    expect(run.paths).toEqual(['/api/sync/plan']);
    expect(await run.store.readArea('plan')).toEqual(planArea(44));
  });

  it('pulls the shopping list from its own address and counts its lines', async () => {
    const run = setupPull(() => Promise.resolve({ ok: true, value: shoppingSnapshot(45) }));
    expect(await pullArea('shopping', run.deps)).toEqual({ ok: true, count: 3 });
    expect(run.paths).toEqual(['/api/sync/shopping']);
    expect(await run.store.readArea('shopping')).toEqual(shoppingArea(45));
  });

  const failures: [string, ApiResult<unknown>, Record<string, unknown>][] = [
    ['no network', { ok: false, status: 0, error: 'network' }, { reason: 'network' }],
    ['no session', { ok: false, status: 401, error: 'unauthorized' }, { reason: 'unauthorized' }],
    ['a broken answer', { ok: false, status: 200, error: 'bad-response' }, { reason: 'outdated' }],
    [
      'a refusal',
      { ok: false, status: 403, error: 'forbidden' },
      { reason: 'forbidden', status: 403 },
    ],
    [
      'a server error',
      { ok: false, status: 500, error: 'unknown' },
      { reason: 'server', status: 500 },
    ],
    [
      'a gateway error',
      { ok: false, status: 502, error: 'unknown' },
      { reason: 'server', status: 502 },
    ],
    [
      'an unexpected status',
      { ok: false, status: 404, error: 'unknown' },
      { reason: 'unexpected', status: 404 },
    ],
  ];
  for (const [name, answer, expected] of failures) {
    it(`keeps the old copy on ${name}`, async () => {
      const run = setupPull(() => Promise.resolve(answer));
      await run.store.writeArea(recipesArea(5));
      expect(await pullArea('recipes', run.deps)).toEqual({ ok: false, ...expected });
      expect(await run.store.readArea('recipes')).toEqual(recipesArea(5));
      expect((await run.store.readMeta()).lastContact).toBeUndefined();
    });
  }

  it('gives up after 20 s and keeps the old copy', async () => {
    let finish: (result: ApiResult<unknown>) => void = () => undefined;
    const run = setupPull(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await run.store.writeArea(recipesArea(5));
    const pulling = pullArea('recipes', run.deps);
    run.clock.advance(PULL_TIMEOUT_MS);
    // The aborted request ends like a network failure.
    finish({ ok: false, status: 0, error: 'network' });
    expect(await pulling).toEqual({ ok: false, reason: 'timeout' });
    expect(await run.store.readArea('recipes')).toEqual(recipesArea(5));
  });
});

describe('areaCount', () => {
  it('counts recipes and pantry items, and nothing for a copy that does not fit', () => {
    expect(areaCount('recipes', snapshot(1))).toBe(0);
    expect(areaCount('pantry', pantrySnapshot(1))).toBe(2);
    expect(areaCount('pantry', snapshot(1))).toBe(0);
    expect(areaCount('plan', pantrySnapshot(1))).toBe(0);
    expect(areaCount('plan', planSnapshot(1))).toBe(3);
    expect(areaCount('shopping', planSnapshot(1))).toBe(0);
    expect(areaCount('shopping', shoppingSnapshot(1))).toBe(3);
  });
});

describe('rememberOwnTx', () => {
  it('appends and keeps the last 200', () => {
    expect(rememberOwnTx({ ownTx: [1, 2] }, 3)).toEqual([1, 2, 3]);
    const many = Array.from({ length: OWN_TX_KEEP }, (_, i) => i + 1);
    const kept = rememberOwnTx({ ownTx: many }, 999);
    expect(kept).toHaveLength(OWN_TX_KEEP);
    expect(kept[0]).toBe(2);
    expect(kept.at(-1)).toBe(999);
  });
});

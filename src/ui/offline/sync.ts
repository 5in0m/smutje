// Quiet check for news on the server and pulling an area on a tap (ADR-017, replaces the reload of step 6).
// Time, visibility, network and answers come in as parameters, so that tests control them.
import type { z } from 'zod';
import type { ChangesResponse } from '../../domain/contract/recipes.ts';
import { pantrySnapshotResponse } from '../../domain/contract/pantry.ts';
import { favoritesResponse } from '../../domain/contract/ratings.ts';
import { planSnapshotResponse } from '../../domain/contract/plan.ts';
import { shoppingSnapshotResponse } from '../../domain/contract/shopping.ts';
import { recipeSnapshotResponse } from '../../domain/contract/sync.ts';
import { summarizeChanges, type AreaNews, type SyncArea } from '../../domain/offline/news.ts';
import type { ApiResult } from '../api/client.ts';
import type { DeviceMeta, LocalStore } from '../local/store.ts';

/** The server sends at most this many changes per answer (step 5). */
export const CHANGES_PAGE = 500;
export const POLL_INTERVAL_MS = 60_000;
export const POLL_TIMEOUT_MS = 5_000;
export const POLL_MAX_PAGES = 3;
export const PULL_TIMEOUT_MS = 20_000;
export const OWN_TX_KEEP = 200;

/** Areas whose snapshot exists. */
export const BUILT_AREAS: SyncArea[] = ['recipes', 'pantry', 'plan', 'shopping'];

export type News = Record<SyncArea, AreaNews>;

/** Runs `run` after `ms` milliseconds; returns a function that cancels it. */
export type After = (ms: number, run: () => void) => () => void;

export interface PollDeps {
  /** One page of `/api/changes?since=<since>`; `undefined` when it could not be read. */
  fetchChanges: (since: number, signal: AbortSignal) => Promise<ChangesResponse | undefined>;
  /** The `seq` of every synced area; an area without a copy is missing. */
  readSince: () => Promise<Partial<Record<SyncArea, number>>>;
  readOwnTx: () => Promise<readonly number[]>;
  every: (ms: number, run: () => void) => () => void;
  after: After;
  onVisible: (run: () => void) => () => void;
  onOnline: (run: () => void) => () => void;
  isVisible: () => boolean;
  isOnline: () => boolean;
  now: () => string;
  onContact: (now: string) => void;
  /** `complete: false`: there was more than three pages, or the server started over. */
  onNews: (news: News, complete: boolean) => void;
  onUnreachable: () => void;
}

const TIMEOUT = Symbol('timeout');

/** Starts the quiet check; it never loads or stores data. Returns a function that stops it. */
export function startPolling(deps: PollDeps): () => void {
  let running = false;
  let stopped = false;
  /** A function, so that the check after `await` reads the current value. */
  const isStopped = (): boolean => stopped;

  const poll = async (): Promise<void> => {
    if (running || isStopped() || !deps.isVisible() || !deps.isOnline()) return;
    running = true;
    const controller = new AbortController();
    let cancelTimer: () => void = () => undefined;
    const timeout = new Promise<typeof TIMEOUT>((resolve) => {
      cancelTimer = deps.after(POLL_TIMEOUT_MS, () => {
        controller.abort();
        resolve(TIMEOUT);
      });
    });
    try {
      const since = await deps.readSince();
      const seqs = Object.values(since);
      if (seqs.length === 0) return;
      const from = Math.min(...seqs);
      const changes: ChangesResponse['changes'] = [];
      let seq = from;
      let complete = false;
      for (let page = 0; page < POLL_MAX_PAGES; page += 1) {
        const answer = await Promise.race([deps.fetchChanges(seq, controller.signal), timeout]);
        if (isStopped()) return;
        if (answer === undefined || answer === TIMEOUT) {
          deps.onUnreachable();
          return;
        }
        // A fresh database answers with a smaller number: everything may be new.
        if (answer.lastSeq < seq) break;
        changes.push(...answer.changes);
        seq = answer.lastSeq;
        if (answer.changes.length < CHANGES_PAGE) {
          complete = true;
          break;
        }
      }
      const ownTx = new Set(await deps.readOwnTx());
      if (isStopped()) return;
      deps.onContact(deps.now());
      deps.onNews(summarizeChanges(changes, ownTx, since), complete);
    } finally {
      cancelTimer();
      running = false;
    }
  };

  const run = (): void => {
    void poll();
  };
  const stops = [deps.every(POLL_INTERVAL_MS, run), deps.onVisible(run), deps.onOnline(run)];
  return () => {
    stopped = true;
    for (const stop of stops) stop();
  };
}

export type PullResult =
  | { ok: true; count: number }
  | { ok: false; reason: 'network' | 'timeout' | 'unauthorized' | 'outdated' }
  /** The server answered, but not as hoped: `status` is what it said. */
  | { ok: false; reason: 'forbidden' | 'server' | 'unexpected'; status: number };

export type GetJson = <S extends z.ZodType>(
  path: string,
  schema: S,
  signal: AbortSignal,
) => Promise<ApiResult<z.infer<S>>>;

export interface PullDeps {
  get: GetJson;
  store: LocalStore;
  after: After;
  now: () => string;
}

interface Source {
  path: string;
  schema: z.ZodType<{ seq: number }>;
  /** Takes data already checked against `schema`. */
  count: (data: unknown) => number;
}

function source<S extends z.ZodType<{ seq: number }>>(
  path: string,
  schema: S,
  count: (data: z.infer<S>) => number,
): Source {
  return { path, schema, count: (data) => count(data as z.infer<S>) };
}

/** Where each built area comes from and how many entries it shows on the device. */
const SOURCES: Partial<Record<SyncArea, Source>> = {
  recipes: source('/api/sync/recipes', recipeSnapshotResponse, (data) => data.recipes.length),
  pantry: source('/api/sync/pantry', pantrySnapshotResponse, (data) => data.items.length),
  plan: source('/api/sync/plan', planSnapshotResponse, (data) => data.entries.length),
  shopping: source(
    '/api/sync/shopping',
    shoppingSnapshotResponse,
    (data) => data.list?.list.lines.length ?? 0,
  ),
};

/** How many entries an area on the device holds, for "{count} auf dem Gerät". */
export function areaCount(area: SyncArea, data: unknown): number {
  const source = SOURCES[area];
  if (source === undefined) return 0;
  const parsed = source.schema.safeParse(data);
  return parsed.success ? source.count(parsed.data) : 0;
}

/** Fetches the snapshot of `area`, checks it and replaces the copy; on any failure the old copy stays. */
export async function pullArea(area: SyncArea, deps: PullDeps): Promise<PullResult> {
  const source = SOURCES[area];
  if (source === undefined) throw new Error(`The area ${area} is not built yet.`);
  const controller = new AbortController();
  // Only the time limit aborts, so an aborted signal means: too slow.
  const cancelTimer = deps.after(PULL_TIMEOUT_MS, () => {
    controller.abort();
  });
  const result = await deps.get(source.path, source.schema, controller.signal);
  // The favorites come with the recipes, so that the list never asks on its own (U6).
  const favorites =
    area === 'recipes' && result.ok
      ? await deps.get('/api/favorites', favoritesResponse, controller.signal)
      : undefined;
  cancelTimer();
  if (!result.ok) {
    if (result.status === 401) return { ok: false, reason: 'unauthorized' };
    if (result.error === 'bad-response') return { ok: false, reason: 'outdated' };
    // Status 0 means no answer at all; only then the connection is to blame.
    if (result.status === 403) return { ok: false, reason: 'forbidden', status: 403 };
    if (result.status >= 500) return { ok: false, reason: 'server', status: result.status };
    if (result.status !== 0) return { ok: false, reason: 'unexpected', status: result.status };
    return { ok: false, reason: controller.signal.aborted ? 'timeout' : 'network' };
  }
  const now = deps.now();
  await deps.store.writeArea({ area, seq: result.value.seq, pulledAt: now, data: result.value });
  // Without an answer for the favorites the ones of the last pull stay.
  await deps.store.writeMeta(
    favorites?.ok === true
      ? { lastContact: now, favorites: favorites.value.recipes }
      : { lastContact: now },
  );
  return { ok: true, count: source.count(result.value) };
}

/** The own commands after `tx`, the last OWN_TX_KEEP of them. */
export function rememberOwnTx(meta: Pick<DeviceMeta, 'ownTx'>, tx: number): number[] {
  return [...meta.ownTx, tx].slice(-OWN_TX_KEEP);
}

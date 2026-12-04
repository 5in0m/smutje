// What the interface shows about the device: areas with stand and count, news, contact, own commands (ADR-017).
// App.svelte keeps one such object as `$state`; these functions change it and the device store together.
import type { SyncArea } from '../../domain/offline/news.ts';
import type { LocalStore } from '../local/store.ts';
import {
  areaCount,
  BUILT_AREAS,
  pullArea,
  rememberOwnTx,
  type News,
  type PullDeps,
  type PullResult,
} from './sync.ts';

export interface AreaInfo {
  seq: number;
  pulledAt: string;
  count: number;
}

export interface DeviceState {
  areas: Partial<Record<SyncArea, AreaInfo>>;
  /** From the last quiet check; `undefined` before the first one. */
  news: News | undefined;
  /** False when the last check found more than it read, or a fresh database. */
  complete: boolean;
  /** False when the last request to the server failed. */
  reachable: boolean;
  lastContact: string | undefined;
  ownTx: number[];
  pending: number;
  pulling: Partial<Record<SyncArea, boolean>>;
}

export const emptyDeviceState = (): DeviceState => ({
  areas: {},
  news: undefined,
  complete: true,
  reachable: true,
  lastContact: undefined,
  ownTx: [],
  pending: 0,
  pulling: {},
});

/** Reads what the device keeps into `state`. */
export async function loadDevice(state: DeviceState, store: LocalStore): Promise<void> {
  const meta = await store.readMeta();
  const areas: DeviceState['areas'] = {};
  for (const area of BUILT_AREAS) {
    const stored = await store.readArea(area);
    if (stored !== undefined) {
      areas[area] = {
        seq: stored.seq,
        pulledAt: stored.pulledAt,
        count: areaCount(area, stored.data),
      };
    }
  }
  state.areas = areas;
  state.lastContact = meta.lastContact;
  state.ownTx = meta.ownTx;
  state.pending = (await store.listPending()).length;
}

/** The `since` of the quiet check: the `seq` of every synced area. */
export function syncedSince(state: DeviceState): Partial<Record<SyncArea, number>> {
  const since: Partial<Record<SyncArea, number>> = {};
  for (const [area, info] of Object.entries(state.areas) as [SyncArea, AreaInfo][]) {
    since[area] = info.seq;
  }
  return since;
}

export async function noteContact(
  state: DeviceState,
  store: LocalStore,
  now: string,
): Promise<void> {
  state.reachable = true;
  state.lastContact = now;
  await store.writeMeta({ lastContact: now });
}

export async function noteOwnTx(state: DeviceState, store: LocalStore, tx: number): Promise<void> {
  // A plain array for the store: what `state` hands out may be a Proxy of Svelte, which IndexedDB cannot clone.
  const ownTx = rememberOwnTx({ ownTx: [...state.ownTx] }, tx);
  state.ownTx = ownTx;
  await store.writeMeta({ ownTx });
}

/** Pulls one area; on success the area shows its new stand and its news are gone. */
export async function pullInto(
  state: DeviceState,
  area: SyncArea,
  deps: PullDeps,
): Promise<PullResult> {
  state.pulling[area] = true;
  try {
    const result = await pullArea(area, deps);
    if (result.ok) {
      const stored = await deps.store.readArea(area);
      if (stored !== undefined) {
        state.areas[area] = { seq: stored.seq, pulledAt: stored.pulledAt, count: result.count };
      }
      state.lastContact = stored?.pulledAt ?? state.lastContact;
      state.reachable = true;
      if (state.news !== undefined) state.news[area] = { count: 0, ids: [] };
    } else if (result.reason === 'network' || result.reason === 'timeout') {
      state.reachable = false;
    }
    return result;
  } finally {
    state.pulling[area] = false;
  }
}

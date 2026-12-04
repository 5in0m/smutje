// Tests the device state the interface shows, on the memory store (ADR-017).
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../api/client.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import { pantryArea, pantrySnapshot, recipesArea, snapshot } from '../local/store-contract.ts';
import {
  emptyDeviceState,
  loadDevice,
  noteContact,
  noteOwnTx,
  pullInto,
  syncedSince,
} from './device.ts';
import type { GetJson } from './sync.ts';

const NOW = '2026-11-20T13:00:00.000Z';
const noTimer = () => () => undefined;

function pullDeps(answer: ApiResult<unknown>) {
  const store = createMemoryStore(() => 'device-1');
  const get: GetJson = () => Promise.resolve(answer) as never;
  return { get, store, after: noTimer, now: () => NOW };
}

describe('loadDevice', () => {
  it('reads the synced areas with their count, the contact and the own commands', async () => {
    const store = createMemoryStore(() => 'device-1');
    await store.writeArea(recipesArea(5));
    await store.writeMeta({ lastContact: NOW, ownTx: [3] });
    const state = emptyDeviceState();
    await loadDevice(state, store);
    expect(state.areas).toEqual({
      recipes: { seq: 5, pulledAt: '2026-11-20T13:00:00.000Z', count: 0 },
    });
    expect(state.lastContact).toBe(NOW);
    expect(state.ownTx).toEqual([3]);
    expect(syncedSince(state)).toEqual({ recipes: 5 });
  });

  it('reads the pantry next to the recipes', async () => {
    const store = createMemoryStore(() => 'device-1');
    await store.writeArea(recipesArea(5));
    await store.writeArea(pantryArea(8));
    const state = emptyDeviceState();
    await loadDevice(state, store);
    expect(state.areas.pantry).toEqual({ seq: 8, pulledAt: NOW, count: 2 });
    expect(syncedSince(state)).toEqual({ recipes: 5, pantry: 8 });
  });

  it('knows no area before the first sync', async () => {
    const state = emptyDeviceState();
    await loadDevice(state, createMemoryStore());
    expect(state.areas).toEqual({});
    expect(syncedSince(state)).toEqual({});
  });
});

describe('pullInto', () => {
  it('shows the new stand and clears the news of the area', async () => {
    const deps = pullDeps({ ok: true, value: snapshot(9) });
    const state = emptyDeviceState();
    state.news = {
      recipes: { count: 2, ids: ['a', 'b'] },
      plan: { count: 0, ids: [] },
      shopping: { count: 0, ids: [] },
      pantry: { count: 0, ids: [] },
    };
    state.reachable = false;
    expect(await pullInto(state, 'recipes', deps)).toEqual({ ok: true, count: 0 });
    expect(state.areas.recipes).toEqual({ seq: 9, pulledAt: NOW, count: 0 });
    expect(state.news.recipes).toEqual({ count: 0, ids: [] });
    expect(state.reachable).toBe(true);
    expect(state.lastContact).toBe(NOW);
    expect(state.pulling.recipes).toBe(false);
  });

  it('shows the pantry with its count after a pull', async () => {
    const deps = pullDeps({ ok: true, value: pantrySnapshot(11) });
    const state = emptyDeviceState();
    expect(await pullInto(state, 'pantry', deps)).toEqual({ ok: true, count: 2 });
    expect(state.areas.pantry).toEqual({ seq: 11, pulledAt: NOW, count: 2 });
    expect(state.areas.recipes).toBeUndefined();
  });

  it('keeps the old stand and marks the server unreachable when there is no network', async () => {
    const deps = pullDeps({ ok: false, status: 0, error: 'network' });
    const state = emptyDeviceState();
    state.areas.recipes = { seq: 5, pulledAt: NOW, count: 7 };
    expect(await pullInto(state, 'recipes', deps)).toEqual({ ok: false, reason: 'network' });
    expect(state.areas.recipes).toEqual({ seq: 5, pulledAt: NOW, count: 7 });
    expect(state.reachable).toBe(false);
  });
});

describe('contact and own commands', () => {
  it('stores the contact and the own commands on the device', async () => {
    const store = createMemoryStore(() => 'device-1');
    const state = emptyDeviceState();
    state.reachable = false;
    await noteContact(state, store, NOW);
    await noteOwnTx(state, store, 12);
    expect(state.reachable).toBe(true);
    expect(await store.readMeta()).toMatchObject({ lastContact: NOW, ownTx: [12] });
  });

  it('stores plain values, also when the state is a reactive proxy of Svelte', async () => {
    const store = createMemoryStore(() => 'device-1');
    // Svelte hands out every array of `$state` wrapped in a Proxy; IndexedDB and structuredClone refuse it.
    const state = new Proxy(emptyDeviceState(), {
      get: (target, key) => {
        const value: unknown = Reflect.get(target, key);
        return Array.isArray(value) ? new Proxy(value, {}) : value;
      },
    });
    state.ownTx = [5];
    await noteOwnTx(state, store, 6);
    expect((await store.readMeta()).ownTx).toEqual([5, 6]);
  });
});

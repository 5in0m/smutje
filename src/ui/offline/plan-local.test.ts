// Tests reading and changing the plan copy on the device, on the memory store (ADR-017).
import { describe, expect, it } from 'vitest';
import { createMemoryStore } from '../local/memory-store.ts';
import { pantryArea, planArea, planSnapshot } from '../local/store-contract.ts';
import { emptyDeviceState } from './device.ts';
import { withoutPlanEntry } from './plan-area.ts';
import { changePlan, planEntryFromDraft, readPlanSnapshot } from './plan-local.ts';

const ID = '00000000-0000-4000-8000-000000000021';

describe('readPlanSnapshot and changePlan', () => {
  it('reads the copy, and nothing before the first sync', async () => {
    const store = createMemoryStore(() => 'device-1');
    await store.writeArea(pantryArea(3));
    expect(await readPlanSnapshot(store)).toBeUndefined();
    await store.writeArea(planArea(4));
    expect(await readPlanSnapshot(store)).toEqual(planSnapshot(4));
  });

  it('stores the change, keeps seq and stand and updates the count', async () => {
    const store = createMemoryStore(() => 'device-1');
    await store.writeArea(planArea(4));
    const device = emptyDeviceState();
    device.areas.plan = { seq: 4, pulledAt: '2026-11-20T13:00:00.000Z', count: 3 };
    await changePlan(device, store, (s) => withoutPlanEntry(s, ID));
    expect((await store.readArea('plan'))?.seq).toBe(4);
    expect((await readPlanSnapshot(store))?.entries).toHaveLength(2);
    expect(device.areas.plan.count).toBe(2);
  });

  it('changes nothing without a copy', async () => {
    const store = createMemoryStore(() => 'device-1');
    const device = emptyDeviceState();
    await changePlan(device, store, (s) => withoutPlanEntry(s, ID));
    expect(await store.readArea('plan')).toBeUndefined();
  });
});

describe('planEntryFromDraft', () => {
  it('adds id and cooked, or gives nothing for a draft that does not fit', () => {
    const draft = { date: '2026-11-17', mealId: 'abend', text: 'Suppe', persons: 2 };
    expect(planEntryFromDraft(draft, ID, false)).toEqual({ ...draft, id: ID, cooked: false });
    expect(planEntryFromDraft({ ...draft, text: undefined }, ID, false)).toBeUndefined();
  });
});

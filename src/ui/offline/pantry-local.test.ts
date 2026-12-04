// Tests reading and changing the pantry copy on the device, on the memory store (ADR-011, ADR-017).
import { describe, expect, it } from 'vitest';
import { createMemoryStore } from '../local/memory-store.ts';
import { pantryArea, pantrySnapshot, recipesArea } from '../local/store-contract.ts';
import { emptyDeviceState } from './device.ts';
import { withoutPantryItem } from './pantry-area.ts';
import { changePantry, pantryItemFromDraft, readPantrySnapshot } from './pantry-local.ts';

const ID = '00000000-0000-4000-8000-000000000011';

describe('readPantrySnapshot', () => {
  it('reads the copy, and nothing before the first sync', async () => {
    const store = createMemoryStore(() => 'device-1');
    expect(await readPantrySnapshot(store)).toBeUndefined();
    await store.writeArea(recipesArea(3));
    expect(await readPantrySnapshot(store)).toBeUndefined();
    await store.writeArea(pantryArea(4));
    expect(await readPantrySnapshot(store)).toEqual(pantrySnapshot(4));
  });
});

describe('changePantry', () => {
  it('stores the change, keeps seq and stand and updates the count', async () => {
    const store = createMemoryStore(() => 'device-1');
    await store.writeArea(pantryArea(4));
    const device = emptyDeviceState();
    device.areas.pantry = { seq: 4, pulledAt: '2026-11-20T13:00:00.000Z', count: 2 };
    await changePantry(device, store, (s) => withoutPantryItem(s, ID));
    const stored = await store.readArea('pantry');
    expect(stored?.seq).toBe(4);
    expect(stored?.pulledAt).toBe('2026-11-20T13:00:00.000Z');
    expect((await readPantrySnapshot(store))?.items).toHaveLength(1);
    expect(device.areas.pantry.count).toBe(1);
  });

  it('changes nothing without a copy', async () => {
    const store = createMemoryStore(() => 'device-1');
    const device = emptyDeviceState();
    await changePantry(device, store, (s) => withoutPantryItem(s, ID));
    expect(await store.readArea('pantry')).toBeUndefined();
    expect(device.areas.pantry).toBeUndefined();
  });
});

describe('pantryItemFromDraft', () => {
  it('adds the id, or gives nothing for a draft that does not fit', () => {
    const draft = { name: 'Salz', locationId: 'vorratsschrank' };
    expect(pantryItemFromDraft(draft, ID)).toEqual({ ...draft, id: ID });
    expect(pantryItemFromDraft({ ...draft, amount: 'viel' }, ID)).toBeUndefined();
  });
});

// Tests naming a line key and discarding the unsent status events while baskets and written lines stay (X14, ADR-017).
import { describe, expect, it } from 'vitest';
import type { DeviceEvent, PendingAdd } from '../../domain/contract/shopping.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import { LIST_ID } from '../local/store-contract.ts';
import { discardShoppingEvents, nameOfKey } from './shopping-discard.ts';
import { pendingOf, pendingOfAdd } from './shopping-local.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const event = (n: number): DeviceEvent => ({
  id: id(n),
  listId: LIST_ID,
  key: `name|zeile ${String(n)}|-`,
  basedOn: null,
  status: 'bought',
  at: new Date(Date.UTC(2026, 10, 23, 8, n)).toISOString(),
});

describe('nameOfKey', () => {
  it('reads the name of a free line, a known food, and falls back to the food id', () => {
    expect(nameOfKey('name|kirschtomaten|g', [])).toBe('kirschtomaten');
    expect(nameOfKey('f1|mass', [{ id: 'f1', name: 'Kirschtomaten' }])).toBe('Kirschtomaten');
    expect(nameOfKey('f2|mass', [])).toBe('f2');
  });
});

describe('discardShoppingEvents', () => {
  it('removes only the status events and answers how many', async () => {
    const store = createMemoryStore(() => 'device-1');
    const add: PendingAdd = {
      format: 'smutje.shopping-add',
      id: id(10),
      listId: LIST_ID,
      key: 'name|kerzen|-',
      name: 'Kerzen',
      at: '2026-11-23T09:00:00.000Z',
    };
    await store.addPending(pendingOf(event(1)));
    await store.addPending(pendingOf(event(2)));
    await store.addPending(pendingOfAdd(add));
    await store.addPending({
      id: id(11),
      area: 'pantry',
      createdAt: '2026-11-23T09:30:00.000Z',
      body: { basket: true },
    });
    expect(await discardShoppingEvents(store)).toBe(2);
    expect((await store.listPending()).map((change) => change.id).sort()).toEqual([id(10), id(11)]);
  });
});

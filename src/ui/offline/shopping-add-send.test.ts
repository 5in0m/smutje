// Tests sending lines written down without network against a made-up server: order baskets → lines → events, 404, network failure, a second run after a break (ADR-043).
import { describe, expect, it } from 'vitest';
import type { DeviceEvent, PendingAdd } from '../../domain/contract/shopping.ts';
import type { SyncArea } from '../../domain/offline/news.ts';
import type { ApiResult } from '../api/client.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import { LIST_ID } from '../local/store-contract.ts';
import type { BasketSendResult } from './basket-send.ts';
import { sendPendingAdds, sendShoppingAll } from './shopping-add-send.ts';
import { pendingOf, pendingOfAdd } from './shopping-local.ts';

type AddAnswer = ApiResult<{ tx: number }>;

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const add = (n: number, name: string): PendingAdd => ({
  format: 'smutje.shopping-add',
  id: id(n),
  listId: LIST_ID,
  key: `name|${name.toLowerCase()}|-`,
  name,
  at: `2026-11-23T08:0${String(n)}:00.000Z`,
});

const tick = (n: number, key: string): DeviceEvent => ({
  id: id(100 + n),
  listId: LIST_ID,
  key,
  basedOn: null,
  status: 'bought',
  at: `2026-11-23T09:0${String(n)}:00.000Z`,
});

const noBaskets: BasketSendResult = {
  sent: 0,
  booked: 0,
  tx: null,
  merged: [],
  codeTaken: 0,
  rejected: 0,
};

/** A store with two lines written down and a tick on the first; `answer` per line, the server keeps the keys it has. */
async function setup(answer: (a: { key: string }, keys: Set<string>) => AddAnswer) {
  const store = createMemoryStore(() => 'device-1');
  const milk = add(1, 'Milch');
  const bread = add(2, 'Brot');
  await store.addPending(pendingOfAdd(milk));
  await store.addPending(pendingOfAdd(bread));
  await store.addPending(pendingOf(tick(1, milk.key)));
  const calls: string[] = [];
  const pulled: SyncArea[] = [];
  const server = new Set<string>();
  const adds = {
    store,
    post: (listId: string, body: { name: string; key: string }) => {
      calls.push(`line ${body.name}`);
      expect(listId).toBe(LIST_ID);
      expect(body).not.toHaveProperty('version');
      const result = answer(body, server);
      if (result.ok) server.add(body.key);
      return Promise.resolve(result);
    },
    onAdded: () => Promise.resolve(),
  };
  const run = () =>
    sendShoppingAll({
      baskets: () => {
        calls.push('baskets');
        return Promise.resolve(noBaskets);
      },
      adds,
      events: {
        store,
        post: (body) => {
          calls.push(`events ${String(body.events.length)}`);
          return Promise.resolve({
            ok: true,
            value: {
              results: body.events.map((e) => ({ eventId: e.id, result: 'accepted' as const })),
              tx: 12,
            },
          });
        },
        onConfirmed: () => Promise.resolve(),
        pull: (area) => {
          pulled.push(area);
          return Promise.resolve({ ok: true, count: 0 });
        },
      },
    });
  const left = async () => (await store.listPending()).map((change) => change.id).sort();
  return { store, run, calls, pulled, left, milk, bread, server, adds };
}

const ok: AddAnswer = { ok: true, value: { tx: 11 } };

describe('sendShoppingAll', () => {
  it('sends baskets, then the lines, then the events, and empties pending', async () => {
    const s = await setup(() => ok);
    const result = await s.run();
    expect(s.calls).toEqual(['baskets', 'line Milch', 'line Brot', 'events 1']);
    expect(result.adds).toEqual({ sent: 2, rejected: [], kept: 0 });
    expect(result.events).toMatchObject({ ok: true, sent: 1 });
    expect(await s.left()).toEqual([]);
    expect(s.pulled).toEqual(['shopping', 'pantry']);
  });

  it('removes a line and its events on 404 and names it', async () => {
    const s = await setup(() => ({ ok: false, status: 404, error: 'not-found' }));
    const result = await s.run();
    expect(result.adds).toEqual({ sent: 0, rejected: ['Milch', 'Brot'], kept: 0 });
    expect(await s.left()).toEqual([]);
    expect(s.calls).toEqual(['baskets', 'line Milch', 'line Brot']);
    expect(s.pulled).toEqual(['shopping']);
  });

  it('keeps everything on a network failure and sends no events', async () => {
    const s = await setup(() => ({ ok: false, status: 0, error: 'network' }));
    const result = await s.run();
    expect(result.adds).toEqual({ sent: 0, rejected: [], kept: 0, failure: 'network' });
    expect(result.events).toBeUndefined();
    expect(s.calls).toEqual(['baskets', 'line Milch']);
    expect(await s.left()).toEqual([s.milk.id, s.bread.id, id(101)].sort());
    expect(s.pulled).toEqual([]);
  });

  it('stops after failed baskets before any line', async () => {
    const s = await setup(() => ok);
    const result = await sendShoppingAll({
      baskets: () => Promise.resolve({ ...noBaskets, failure: 'network' }),
      adds: s.adds,
      events: {
        store: s.store,
        post: () => Promise.reject(new Error('no events expected')),
        onConfirmed: () => Promise.resolve(),
        pull: () => Promise.resolve({ ok: true, count: 0 }),
      },
    });
    expect(result.adds).toBeUndefined();
    expect(s.calls).toEqual([]);
  });

  it('adds nothing twice when a second run follows a break in the middle', async () => {
    let calls = 0;
    const s = await setup(() => {
      calls += 1;
      return calls === 2 ? { ok: false, status: 0, error: 'network' } : ok;
    });
    await s.run();
    expect(await s.left()).toEqual([s.bread.id, id(101)].sort());
    await s.run();
    expect(s.calls).toEqual([
      'baskets',
      'line Milch',
      'line Brot',
      'baskets',
      'line Brot',
      'events 1',
    ]);
    expect([...s.server].sort()).toEqual(['name|brot|-', 'name|milch|-']);
    expect(await s.left()).toEqual([]);
  });
});

describe('sendPendingAdds', () => {
  it('keeps a line the server refuses otherwise, and goes on with the next', async () => {
    const s = await setup((body) =>
      body.key === 'name|milch|-' ? { ok: false, status: 422, error: 'invalid' } : ok,
    );
    expect(await sendPendingAdds(s.adds)).toEqual({ sent: 1, rejected: [], kept: 1 });
    expect(await s.left()).toEqual([s.milk.id, id(101)].sort());
  });

  it('stops on a lost session and on an answer that does not fit', async () => {
    const lost = await setup(() => ({ ok: false, status: 401, error: 'unauthorized' }));
    expect(await sendPendingAdds(lost.adds)).toMatchObject({ sent: 0, failure: 'unauthorized' });
    const odd = await setup(() => ({ ok: false, status: 200, error: 'bad-response' }));
    expect(await sendPendingAdds(odd.adds)).toMatchObject({ sent: 0, failure: 'outdated' });
    expect(odd.calls).toEqual(['line Milch']);
  });
});

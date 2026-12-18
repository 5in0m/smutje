// Tests sending unsent shopping events against a made-up server: packets, confirmed, rejected, network failure (ADR-017).
import { describe, expect, it } from 'vitest';
import type { DeviceEvent, EventResult } from '../../domain/contract/shopping.ts';
import type { SyncArea } from '../../domain/offline/news.ts';
import type { ApiResult } from '../api/client.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import { LIST_ID } from '../local/store-contract.ts';
import { pendingOf } from './shopping-local.ts';
import { sendPending } from './shopping-send.ts';

type Answer = ApiResult<{ results: EventResult[]; tx: number | null }>;

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** `count` events on different lines, one minute apart, so that the store keeps their order. */
function events(count: number): DeviceEvent[] {
  return Array.from({ length: count }, (_, i) => ({
    id: id(i + 1),
    listId: LIST_ID,
    key: `name|zeile ${String(i)}|-`,
    basedOn: null,
    status: 'bought' as const,
    at: new Date(Date.UTC(2026, 10, 23, 8, i)).toISOString(),
  }));
}

/** A store with the events and a server that answers with `answer` for each packet. */
async function setup(list: DeviceEvent[], answer: (packet: DeviceEvent[]) => Answer) {
  const store = createMemoryStore(() => 'device-1');
  for (const event of list) await store.addPending(pendingOf(event));
  const packets: number[] = [];
  const confirmed: string[] = [];
  const pulled: SyncArea[] = [];
  const run = () =>
    sendPending({
      store,
      post: (body) => {
        packets.push(body.events.length);
        return Promise.resolve(answer(body.events));
      },
      onConfirmed: (done) => {
        confirmed.push(...done.map((e) => e.id));
        return Promise.resolve();
      },
      pull: (area) => {
        pulled.push(area);
        return Promise.resolve({ ok: true, count: 0 });
      },
    });
  const left = async () => (await store.listPending()).map((change) => change.id);
  return { run, packets, confirmed, pulled, left };
}

const acceptAll = (packet: DeviceEvent[]): Answer => ({
  ok: true,
  value: { results: packet.map((e) => ({ eventId: e.id, result: 'accepted' })), tx: 9 },
});

describe('sendPending', () => {
  it('empties pending when everything is accepted, then pulls shopping and pantry', async () => {
    const s = await setup(events(3), acceptAll);
    expect(await s.run()).toEqual({ ok: true, sent: 3, rejected: [], dropped: [] });
    expect(await s.left()).toEqual([]);
    expect(s.confirmed).toEqual([id(1), id(2), id(3)]);
    expect(s.pulled).toEqual(['shopping', 'pantry']);
  });

  it('removes duplicates like accepted ones, keeps a rejected event and reports it', async () => {
    const s = await setup(events(3), (packet) => ({
      ok: true,
      value: {
        results: [
          { eventId: packet[0]?.id ?? '', result: 'accepted' },
          { eventId: packet[1]?.id ?? '', result: 'rejected', reason: 'stale-resolve' },
          { eventId: packet[2]?.id ?? '', result: 'duplicate' },
        ],
        tx: 9,
      },
    }));
    expect(await s.run()).toEqual({
      ok: true,
      sent: 2,
      rejected: [{ eventId: id(2), reason: 'stale-resolve' }],
      dropped: [],
    });
    expect(await s.left()).toEqual([id(2)]);
  });

  it('keeps everything on a network failure and pulls nothing', async () => {
    const s = await setup(events(2), () => ({ ok: false, status: 0, error: 'network' }));
    expect(await s.run()).toEqual({
      ok: false,
      reason: 'network',
      sent: 0,
      rejected: [],
      dropped: [],
    });
    expect(await s.left()).toEqual([id(1), id(2)]);
    expect(s.pulled).toEqual([]);
  });

  it('names a lost session and an answer that does not fit', async () => {
    const lost = await setup(events(1), () => ({ ok: false, status: 401, error: 'unauthorized' }));
    expect(await lost.run()).toMatchObject({ ok: false, reason: 'unauthorized' });
    expect(lost.pulled).toEqual([]);
    const odd = await setup(events(1), () => ({ ok: false, status: 200, error: 'bad-response' }));
    expect(await odd.run()).toMatchObject({ ok: false, reason: 'outdated' });
    expect(await odd.left()).toEqual([id(1)]);
  });

  it('sends 450 events in three packets of 200, 200 and 50', async () => {
    const s = await setup(events(450), acceptAll);
    expect(await s.run()).toMatchObject({ ok: true, sent: 450 });
    expect(s.packets).toEqual([200, 200, 50]);
    expect(await s.left()).toEqual([]);
  });

  it('stops at a failed packet: the first stays sent, the rest stays on the device', async () => {
    let calls = 0;
    const s = await setup(events(250), (packet) => {
      calls += 1;
      return calls === 1 ? acceptAll(packet) : { ok: false, status: 0, error: 'network' };
    });
    expect(await s.run()).toEqual({
      ok: false,
      reason: 'network',
      sent: 200,
      rejected: [],
      dropped: [],
    });
    expect(await s.left()).toHaveLength(50);
    expect(s.pulled).toEqual(['shopping', 'pantry']);
  });

  it('does nothing without unsent events', async () => {
    const s = await setup([], acceptAll);
    expect(await s.run()).toEqual({ ok: true, sent: 0, rejected: [], dropped: [] });
    expect(s.packets).toEqual([]);
    expect(s.pulled).toEqual([]);
  });

  it('drops events whose line is gone', async () => {
    const list = events(1);
    const s = await setup(list, (packet) => ({
      ok: true,
      value: {
        results: [{ eventId: packet[0]?.id ?? '', result: 'rejected', reason: 'unknown-line' }],
        tx: null,
      },
    }));
    const result = await s.run();
    expect(result).toMatchObject({ ok: true, sent: 0, rejected: [], dropped: list });
    expect(await s.left()).toEqual([]);
    expect(s.confirmed).toEqual([]);
  });

  it('keeps other refusals', async () => {
    const s = await setup(events(1), (packet) => ({
      ok: true,
      value: {
        results: [{ eventId: packet[0]?.id ?? '', result: 'rejected', reason: 'bad-transition' }],
        tx: null,
      },
    }));
    expect(await s.run()).toMatchObject({
      rejected: [{ eventId: id(1), reason: 'bad-transition' }],
      dropped: [],
    });
    expect(await s.left()).toEqual([id(1)]);
  });

  it('sorts a mixed packet', async () => {
    const list = events(3);
    const s = await setup(list, (packet) => ({
      ok: true,
      value: {
        results: [
          { eventId: packet[0]?.id ?? '', result: 'accepted' },
          { eventId: packet[1]?.id ?? '', result: 'rejected', reason: 'unknown-list' },
          { eventId: packet[2]?.id ?? '', result: 'rejected', reason: 'bad-transition' },
        ],
        tx: 9,
      },
    }));
    expect(await s.run()).toMatchObject({
      sent: 1,
      dropped: [list[1]],
      rejected: [{ eventId: id(3), reason: 'bad-transition' }],
    });
    expect(await s.left()).toEqual([id(3)]);
  });
});

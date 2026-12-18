// Tests putting a line on the list: on the server, written down without network, already there, refused; amount and unit travel along (V11, ADR-043).
import { describe, expect, it } from 'vitest';
import { createMemoryStore } from '../local/memory-store.ts';
import { LIST_ID } from '../local/store-contract.ts';
import { emptyDeviceState } from './device.ts';
import { putLineOnList, type AddInput } from './shopping-add.ts';
import { lineView, pendingAddsOf } from './shopping-local.ts';
import { shoppingSnapshot } from '../local/store-contract.ts';

const clock = {
  newId: () => '00000000-0000-4000-8000-000000000201',
  now: () => '2026-11-26T10:00:00.000Z',
};
const milk = {
  id: 'milch',
  name: 'Milch',
  synonyms: [],
  aisle: 'kuehlregal' as const,
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegetarian' as const,
};

function input(extra: Partial<AddInput> & { fetcher?: typeof fetch } = {}): AddInput {
  return {
    store: createMemoryStore(() => 'device-1'),
    device: emptyDeviceState(),
    list: { id: LIST_ID, version: 3 },
    offline: false,
    choice: { name: 'Milch', foodId: 'milch', amount: 2, unit: 'packung' },
    catalog: { foods: [milk], products: [] },
    knownKeys: new Set(),
    clock,
    ...extra,
  };
}

const answer =
  (status: number, body: unknown): typeof fetch =>
  () =>
    Promise.resolve(Response.json(body, { status }));

describe('putLineOnList', () => {
  it('posts the line with amount and unit and reports the command', async () => {
    let sent: { url: string; body: unknown } | undefined;
    const fetcher = ((url: string, init: RequestInit) => {
      sent = { url, body: JSON.parse(init.body as string) };
      return Promise.resolve(Response.json({ version: 4, tx: 9 }));
    }) as typeof fetch;
    expect(await putLineOnList(input({ fetcher }))).toEqual({ kind: 'added', tx: 9 });
    expect(sent?.url).toBe(`/api/shopping/lists/${LIST_ID}/lines`);
    expect(sent?.body).toEqual({
      version: 3,
      name: 'Milch',
      foodId: 'milch',
      amount: 2,
      unit: 'packung',
    });
  });

  it('writes the line down on the device without network, with amount and unit', async () => {
    const base = input({ offline: true });
    expect(await putLineOnList(base)).toEqual({ kind: 'waiting' });
    expect(base.device.pending).toBe(1);
    const adds = pendingAddsOf(await base.store.listPending());
    expect(adds[0]).toMatchObject({ key: 'milch|packung', amount: 2, unit: 'packung' });
    const views = lineView(shoppingSnapshot(1), [], adds, base.catalog);
    const line = views.find((view) => view.line.key === 'milch|packung')?.line;
    expect(line).toMatchObject({ name: 'Milch', amount: 2, unit: 'packung', manual: true });
  });

  it('writes down when the request does not get through (status 0)', async () => {
    const fetcher = (() => Promise.reject(new TypeError('offline'))) as typeof fetch;
    expect(await putLineOnList(input({ fetcher }))).toEqual({ kind: 'waiting' });
  });

  it('writes nothing for a key that is already on the list', async () => {
    const base = input({ offline: true, knownKeys: new Set(['milch|packung']) });
    expect(await putLineOnList(base)).toEqual({ kind: 'there', key: 'milch|packung' });
    expect(await base.store.listPending()).toEqual([]);
  });

  it('reports a refusal of the server', async () => {
    const fetcher = answer(422, { error: 'invalid' });
    expect(await putLineOnList(input({ fetcher }))).toEqual({ kind: 'failed' });
  });

  it('reports a conflict of the server as a refusal', async () => {
    const fetcher = answer(409, { error: 'conflict', actualVersion: 4 });
    expect(await putLineOnList(input({ fetcher }))).toEqual({ kind: 'failed' });
  });

  it('reports a line the server already has', async () => {
    const fetcher = answer(422, {
      error: 'invalid',
      findings: [{ level: 'error', path: 'name', code: 'duplicate-line' }],
    });
    const base = input({ fetcher });
    expect(await putLineOnList(base)).toEqual({ kind: 'elsewhere', key: 'milch|packung' });
    expect(await base.store.listPending()).toEqual([]);
  });
});

// Tests sending confirmed baskets against a made-up server: 2xx removes, network failure keeps, 4xx keeps with a count, merged names (ADR-028).
import { describe, expect, it } from 'vitest';
import type { BookBasketResponse } from '../../domain/contract/stock-in.ts';
import type { Basket } from '../../domain/model/basket.ts';
import type { SyncArea } from '../../domain/offline/news.ts';
import type { ApiResult } from '../api/client.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import { storeConfirmed, storeDraft } from './basket-local.ts';
import { sendBaskets } from './basket-send.ts';

type Answer = ApiResult<BookBasketResponse>;

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NEW_CODE = '96385074';

const basket = (n: number): Basket => ({
  basketId: id(n),
  origin: 'basket',
  lines: [
    {
      eventId: id(n * 10),
      code: NEW_CODE,
      name: NEW_CODE,
      newProduct: { code: NEW_CODE, name: 'Hafermilch' },
      packs: 1,
      at: '2026-11-23T09:00:00.000Z',
    },
  ],
  confirmedAt: '2026-11-23T09:10:00.000Z',
});

const booked = (b: Basket, merged = false): Answer => ({
  ok: true,
  value: {
    booked: { purchases: 1, pantryItems: 1 },
    products: [
      {
        eventId: b.lines[0]?.eventId ?? '',
        productId: id(77),
        ...(merged ? { merged: true } : {}),
      },
    ],
    tx: 40,
  },
});

/** Two confirmed baskets a minute apart and an open one; the server answers with `answer`. */
async function setup(answer: (b: Basket) => Answer) {
  const store = createMemoryStore(() => 'device-1');
  await storeConfirmed(store, basket(1), '2026-11-23T09:00:00.000Z');
  await storeConfirmed(store, basket(2), '2026-11-23T09:01:00.000Z');
  await storeDraft(
    store,
    { basketId: id(3), origin: 'basket', lines: [] },
    '2026-11-23T09:02:00.000Z',
  );
  const posted: string[] = [];
  const pulled: SyncArea[] = [];
  const txs: number[] = [];
  const run = () =>
    sendBaskets({
      store,
      post: (b) => {
        posted.push(b.basketId);
        return Promise.resolve(answer(b));
      },
      onBooked: (tx) => {
        txs.push(tx);
        return Promise.resolve();
      },
      pull: (area) => {
        pulled.push(area);
        return Promise.resolve({ ok: true, count: 0 });
      },
    });
  const left = async () => (await store.listPending()).map((change) => change.id).sort();
  return { run, left, posted, pulled, txs };
}

describe('sendBaskets', () => {
  it('sends each confirmed basket, removes it after 2xx and pulls pantry and shopping', async () => {
    const s = await setup((b) => booked(b, b.basketId === id(2)));
    const result = await s.run();
    expect(s.posted).toEqual([id(1), id(2)]);
    expect(result).toEqual({
      sent: 2,
      booked: 2,
      tx: 40,
      merged: ['Hafermilch'],
      codeTaken: 0,
      rejected: 0,
    });
    expect(await s.left()).toEqual([id(3)]);
    expect(s.pulled).toEqual(['pantry', 'shopping']);
    expect(s.txs).toEqual([40, 40]);
  });

  it('counts lines whose code belongs to another product (V5)', async () => {
    const s = await setup((b) => {
      const answer = booked(b);
      if (!answer.ok) return answer;
      const [product] = answer.value.products;
      return {
        ok: true,
        value: { ...answer.value, products: product ? [{ ...product, codeTaken: true }] : [] },
      };
    });
    expect((await s.run()).codeTaken).toBe(2);
  });

  it('keeps every basket on a network failure and pulls nothing', async () => {
    const s = await setup(() => ({ ok: false, status: 0, error: 'network' }));
    const result = await s.run();
    expect(result).toMatchObject({ sent: 0, failure: 'network' });
    expect(s.posted).toEqual([id(1)]);
    expect(await s.left()).toEqual([id(1), id(2), id(3)]);
    expect(s.pulled).toEqual([]);
  });

  it('keeps a basket on 5xx and stops', async () => {
    const s = await setup(() => ({ ok: false, status: 503, error: 'unavailable' }));
    expect(await s.run()).toMatchObject({ sent: 0, failure: 'network' });
    expect(await s.left()).toEqual([id(1), id(2), id(3)]);
  });

  it('keeps a refused basket (4xx), counts it and sends the next one', async () => {
    const s = await setup((b) =>
      b.basketId === id(1) ? { ok: false, status: 422, error: 'invalid' } : booked(b),
    );
    const result = await s.run();
    expect(result).toMatchObject({ sent: 1, rejected: 1 });
    expect(result.failure).toBeUndefined();
    expect(await s.left()).toEqual([id(1), id(3)]);
  });

  it('stops on 401', async () => {
    const s = await setup(() => ({ ok: false, status: 401, error: 'unauthorized' }));
    expect(await s.run()).toMatchObject({ sent: 0, failure: 'unauthorized' });
    expect(await s.left()).toEqual([id(1), id(2), id(3)]);
  });
});

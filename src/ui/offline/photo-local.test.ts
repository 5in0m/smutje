// Tests photos on the device: at most 10 wait, the photos of a basket go out with it and leave the device, orphans are found (ADR-038).
import { describe, expect, it } from 'vitest';
import type { Basket } from '../../domain/model/basket.ts';
import { createMemoryStore } from '../local/memory-store.ts';
import type { PendingChange } from '../local/store.ts';
import { storeConfirmed, storeDraft } from './basket-local.ts';
import { sendBaskets } from './basket-send.ts';
import {
  newPendingPhoto,
  orphanPhotos,
  pendingPhotos,
  photosOf,
  withoutPhoto,
} from './photo-local.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-11-23T09:00:00.000Z';

const photo = (n: number): PendingChange => {
  const result = newPendingPhoto([], `QUFB${String(n)}`.padEnd(8, 'A'), id(n), AT);
  if (!result.ok) throw new Error('refused');
  return result.change;
};

const basket = (photoPendingId?: string): Basket => ({
  basketId: id(100),
  origin: 'stock-in',
  lines: [
    {
      eventId: id(200),
      name: 'Foto',
      ...(photoPendingId === undefined ? {} : { photoPendingId }),
      at: AT,
    },
  ],
  confirmedAt: AT,
});

describe('newPendingPhoto', () => {
  it('takes ten photos and refuses the eleventh (photo.tooMany)', () => {
    const ten = Array.from({ length: 10 }, (_, n) => photo(n + 1));
    expect(pendingPhotos(ten).size).toBe(10);
    expect(newPendingPhoto(ten, 'AAAA', id(11), AT)).toEqual({ ok: false, reason: 'too-many' });
    expect(newPendingPhoto(ten.slice(1), 'AAAA', id(11), AT).ok).toBe(true);
  });
});

describe('photosOf and orphanPhotos', () => {
  it('names the photos of the lines and the ones nobody names', async () => {
    const store = createMemoryStore(() => 'device-1');
    await store.addPending(photo(1));
    await store.addPending(photo(2));
    const { lines, origin } = basket(id(1));
    await storeDraft(store, { basketId: id(101), origin, lines }, AT);
    const pending = await store.listPending();
    expect(photosOf(basket(id(1)), pending)).toEqual([{ pendingId: id(1), base64: 'QUFB1AAA' }]);
    expect(photosOf(basket(id(9)), pending)).toEqual([]);
    expect(orphanPhotos(pending)).toEqual([id(2)]);
    expect(lines.map(withoutPhoto)).toEqual(basket().lines);
  });
});

describe('sendBaskets with photos', () => {
  it('posts the photos of the basket and removes them with it after 2xx', async () => {
    const store = createMemoryStore(() => 'device-1');
    await store.addPending(photo(1));
    await storeConfirmed(store, basket(id(1)), AT);
    const posted: unknown[] = [];
    const result = await sendBaskets({
      store,
      post: (...args) => {
        posted.push(args[1]);
        return Promise.resolve({
          ok: true,
          value: { booked: { purchases: 1, pantryItems: 1 }, products: [], tx: 5 },
        });
      },
      onBooked: () => Promise.resolve(),
      pull: () => Promise.resolve({ ok: true, count: 0 }),
    });
    expect(result.sent).toBe(1);
    expect(posted).toEqual([[{ pendingId: id(1), base64: 'QUFB1AAA' }]]);
    expect(await store.listPending()).toEqual([]);
  });

  it('keeps the photos when the network fails', async () => {
    const store = createMemoryStore(() => 'device-1');
    await store.addPending(photo(1));
    await storeConfirmed(store, basket(id(1)), AT);
    await sendBaskets({
      store,
      post: () => Promise.resolve({ ok: false, status: 0, error: 'network' }),
      onBooked: () => Promise.resolve(),
      pull: () => Promise.resolve({ ok: true, count: 0 }),
    });
    expect((await store.listPending()).map((change) => change.id).sort()).toEqual([id(1), id(100)]);
  });
});

// Sends the confirmed baskets of the device, one request each; a booked basket leaves `pending`, one that failed stays, its photos with it (ADR-017, ADR-028, ADR-038).
import type { BasketPhoto, BookBasketResponse } from '../../domain/contract/stock-in.ts';
import type { Basket } from '../../domain/model/basket.ts';
import type { SyncArea } from '../../domain/offline/news.ts';
import type { ApiResult } from '../api/client.ts';
import type { LocalStore } from '../local/store.ts';
import { basketsToSend } from './basket-local.ts';
import { photosOf } from './photo-local.ts';
import type { PullResult } from './sync.ts';

export interface BasketSendDeps {
  store: LocalStore;
  /** The basket with the photos of its lines that wait on the device (ADR-038). */
  post: (basket: Basket, photos: BasketPhoto[]) => Promise<ApiResult<BookBasketResponse>>;
  /** The transaction of a booked basket, so that the quiet check does not count it as news. */
  onBooked: (tx: number) => Promise<void>;
  pull: (area: SyncArea) => Promise<PullResult>;
}

export interface BasketSendResult {
  /** Baskets that left the device. */
  sent: number;
  /** Pantry items booked by them. */
  booked: number;
  /** The last transaction that wrote something, for „Rückgängig“. */
  tx: number | null;
  /** Names of new products that existed already on the server and were merged. */
  merged: string[];
  /** Lines whose code belongs to another product; booked without it (V5). */
  codeTaken: number;
  /** Baskets the server refused (4xx); they stay on the device. */
  rejected: number;
  failure?: 'network' | 'unauthorized' | 'outdated';
}

/**
 * Sends every confirmed basket, oldest first. `2xx` removes it from the device; a network error,
 * a `5xx` or `401` stops and keeps the rest; another `4xx` keeps that basket and goes on. After
 * any booked basket the device pulls `pantry` and `shopping`.
 */
export async function sendBaskets(deps: BasketSendDeps): Promise<BasketSendResult> {
  const result: BasketSendResult = {
    sent: 0,
    booked: 0,
    tx: null,
    merged: [],
    codeTaken: 0,
    rejected: 0,
  };
  const pending = await deps.store.listPending();
  for (const { basket } of basketsToSend(pending)) {
    const photos = photosOf(basket, pending);
    const answer = await deps.post(basket, photos);
    if (!answer.ok) {
      if (answer.status === 401) result.failure = 'unauthorized';
      else if (answer.error === 'bad-response') result.failure = 'outdated';
      else if (answer.status === 0 || answer.status >= 500) result.failure = 'network';
      else {
        result.rejected += 1;
        continue;
      }
      break;
    }
    const { booked, products, tx } = answer.value;
    if (tx !== null) {
      await deps.onBooked(tx);
      result.tx = tx;
    }
    await deps.store.removePending([basket.basketId, ...photos.map((photo) => photo.pendingId)]);
    result.sent += 1;
    result.booked += booked.pantryItems;
    for (const product of products) {
      if (product.codeTaken === true) result.codeTaken += 1;
      if (product.merged !== true) continue;
      const line = basket.lines.find((entry) => entry.eventId === product.eventId);
      result.merged.push(line?.newProduct?.name ?? line?.name ?? product.productId);
    }
  }
  if (result.sent > 0 && (await deps.pull('pantry')).ok) await deps.pull('shopping');
  return result;
}

// Sends the waiting baskets of the device from any view (basket, stock-in, shopping list, „Alles abgleichen“) and keeps the device state right (ADR-017, ADR-028).
import type { SyncArea } from '../domain/offline/news.ts';
import { bookBasketResponse } from '../domain/contract/stock-in.ts';
import { sendJson } from './api/client.ts';
import type { LocalStore } from './local/store.ts';
import { basketsToSend } from './offline/basket-local.ts';
import { sendBaskets, type BasketSendResult } from './offline/basket-send.ts';
import { noteOwnTx, type DeviceState } from './offline/device.ts';
import type { PullResult } from './offline/sync.ts';

/** Sends every confirmed basket; nothing to send → nothing happens. */
export async function sendWaitingBaskets(
  device: DeviceState,
  store: LocalStore,
  onPull: (area: SyncArea) => Promise<PullResult>,
): Promise<BasketSendResult> {
  if (basketsToSend(await store.listPending()).length === 0) {
    return { sent: 0, booked: 0, tx: null, merged: [], codeTaken: 0, rejected: 0 };
  }
  const result = await sendBaskets({
    store,
    post: (basket, photos) =>
      sendJson(
        'POST',
        '/api/pantry/basket',
        photos.length === 0 ? basket : { ...basket, photos },
        bookBasketResponse,
      ),
    onBooked: (tx) => noteOwnTx(device, store, tx),
    pull: onPull,
  });
  device.pending = (await store.listPending()).length;
  return result;
}

// Sends the lines written down without network, after the baskets and before the events; idempotent over the key of the line (ADR-043).
import type { PendingAdd } from '../../domain/contract/shopping.ts';
import type { UnitCode } from '../../domain/model/units.ts';
import type { ApiResult } from '../api/client.ts';
import type { LocalStore } from '../local/store.ts';
import type { BasketSendResult } from './basket-send.ts';
import { pendingAddsOf, pendingEventsOf } from './shopping-local.ts';
import { sendPending, type SendDeps, type SendResult } from './shopping-send.ts';

export interface AddSendDeps {
  store: LocalStore;
  /** `POST /api/shopping/lists/:id/lines` without `version`. */
  post: (
    listId: string,
    body: {
      name: string;
      key: string;
      amount?: number;
      unit?: UnitCode;
      foodId?: string;
      productId?: string;
    },
  ) => Promise<ApiResult<{ tx: number }>>;
  onAdded: (tx: number) => Promise<void>;
}

export interface AddSendResult {
  sent: number;
  /** Names of the lines refused because the list is gone (a new one was created). */
  rejected: string[];
  /** Lines the server refused for another reason; they stay on the device. */
  kept: number;
  failure?: 'network' | 'unauthorized' | 'outdated';
}

function bodyOf(add: PendingAdd): Parameters<AddSendDeps['post']>[1] {
  return {
    name: add.name,
    key: add.key,
    ...(add.amount === undefined ? {} : { amount: add.amount }),
    ...(add.unit === undefined ? {} : { unit: add.unit }),
    ...(add.foodId === undefined ? {} : { foodId: add.foodId }),
    ...(add.productId === undefined ? {} : { productId: add.productId }),
  };
}

/**
 * Sends every waiting line, oldest first. Accepted → it leaves `pending`. `404` (list gone) → the
 * line and its unsent events leave, and its name is reported. Network, `5xx`, `401` or an answer that
 * does not fit stop and keep the rest; another `4xx` keeps that line and goes on.
 */
export async function sendPendingAdds(deps: AddSendDeps): Promise<AddSendResult> {
  const result: AddSendResult = { sent: 0, rejected: [], kept: 0 };
  const pending = await deps.store.listPending();
  for (const add of pendingAddsOf(pending)) {
    const answer = await deps.post(add.listId, bodyOf(add));
    if (answer.ok) {
      await deps.onAdded(answer.value.tx);
      await deps.store.removePending([add.id]);
      result.sent += 1;
      continue;
    }
    if (answer.status === 401) result.failure = 'unauthorized';
    else if (answer.error === 'bad-response') result.failure = 'outdated';
    else if (answer.status === 0 || answer.status >= 500) result.failure = 'network';
    else if (answer.status === 404) {
      const events = pendingEventsOf(await deps.store.listPending()).filter(
        (event) => event.listId === add.listId && event.key === add.key,
      );
      await deps.store.removePending([add.id, ...events.map((event) => event.id)]);
      result.rejected.push(add.name);
      continue;
    } else {
      result.kept += 1;
      continue;
    }
    break;
  }
  return result;
}

export interface SendAllResult {
  baskets: BasketSendResult;
  /** Missing when the baskets failed. */
  adds?: AddSendResult;
  /** Missing when the baskets or the lines failed, or there were no events. */
  events?: SendResult;
}

/**
 * „Senden“ of the shopping list: baskets, then the lines written down, then the events (ADR-028,
 * ADR-043), so that the server knows every line before its ticks. A failure stops the later parts.
 * When lines went out without events, the device pulls `shopping` itself.
 */
export async function sendShoppingAll(deps: {
  baskets: () => Promise<BasketSendResult>;
  adds: AddSendDeps;
  events: SendDeps;
}): Promise<SendAllResult> {
  const baskets = await deps.baskets();
  if (baskets.failure !== undefined) return { baskets };
  const adds = await sendPendingAdds(deps.adds);
  if (adds.failure !== undefined) return { baskets, adds };
  if (pendingEventsOf(await deps.events.store.listPending()).length === 0) {
    if (adds.sent > 0 || adds.rejected.length > 0) await deps.events.pull('shopping');
    return { baskets, adds };
  }
  return { baskets, adds, events: await sendPending(deps.events) };
}

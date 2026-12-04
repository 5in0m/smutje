// Basket and stock-in on the device: an open basket and confirmed ones wait in `pending` until they are sent
// (basket-send.ts); taking back until then; an unknown code can go to an existing product (ADR-017, ADR-028).
import { z } from 'zod';
import {
  basketLineSchema,
  basketSchema,
  BASKET_ORIGINS,
  MAX_BASKET_LINES,
  RECENT_BASKET_DAYS,
  type Basket,
  type BasketLine,
  type BasketOrigin,
} from '../../domain/model/basket.ts';
import type { Product } from '../../domain/model/schema.ts';
import { addDays } from '../../domain/model/week.ts';
import { byCreatedAt, type LocalStore, type PendingChange } from '../local/store.ts';
import type { Clock } from './shopping-local.ts';

/** At most this many confirmed baskets wait unsent on one device. */
export const MAX_UNSENT_BASKETS = 5;

/** A basket still being filled: no time of confirmation yet, may be empty. */
export const basketDraftSchema = z.strictObject({
  basketId: z.uuid(),
  origin: z.enum(BASKET_ORIGINS),
  lines: z.array(basketLineSchema).max(MAX_BASKET_LINES),
});
export type BasketDraft = z.infer<typeof basketDraftSchema>;

const draftBody = z.strictObject({ kind: z.literal('basket-draft'), basket: basketDraftSchema });
const basketBody = z.strictObject({ kind: z.literal('basket'), basket: basketSchema });

/** A confirmed basket with the time it was opened on this device. */
export interface WaitingBasket {
  basket: Basket;
  createdAt: string;
}

/** The open basket of this origin, if the device has one. */
export function draftOf(
  pending: readonly PendingChange[],
  origin: BasketOrigin,
): { draft: BasketDraft; createdAt: string } | undefined {
  for (const change of pending) {
    if (change.area !== 'pantry') continue;
    const parsed = draftBody.safeParse(change.body);
    if (parsed.success && parsed.data.basket.origin === origin) {
      return { draft: parsed.data.basket, createdAt: change.createdAt };
    }
  }
  return undefined;
}

/** Confirmed baskets not sent yet, oldest first; broken ones are left out. */
export function basketsToSend(pending: readonly PendingChange[]): WaitingBasket[] {
  return [...pending].sort(byCreatedAt).flatMap((change) => {
    if (change.area !== 'pantry') return [];
    const parsed = basketBody.safeParse(change.body);
    return parsed.success ? [{ basket: parsed.data.basket, createdAt: change.createdAt }] : [];
  });
}

/** The open basket of this origin, or a new empty one. */
export function openBasket(
  pending: readonly PendingChange[],
  origin: BasketOrigin,
  clock: Clock,
): BasketDraft {
  return draftOf(pending, origin)?.draft ?? { basketId: clock.newId(), origin, lines: [] };
}

export type AddLineResult =
  { ok: true; basket: BasketDraft; eventId: string } | { ok: false; reason: 'too-many-lines' };

/**
 * A scanned code in normal form: one more pack if the basket has it; a product known on the device
 * gives id, name and one pack; an unknown code becomes a new product named after the code, which
 * the server assigns when the basket is sent.
 */
export function addLine(
  basket: BasketDraft,
  code: string,
  productsOnDevice: readonly Product[],
  clock: Clock,
  locationId?: string,
): AddLineResult {
  const same = basket.lines.find((line) => line.code === code);
  if (same !== undefined) {
    const packs = Math.min((same.packs ?? 1) + 1, 1000);
    return {
      ok: true,
      basket: { ...basket, lines: basket.lines.map((l) => (l === same ? { ...l, packs } : l)) },
      eventId: same.eventId,
    };
  }
  if (basket.lines.length >= MAX_BASKET_LINES) return { ok: false, reason: 'too-many-lines' };
  const product = productsOnDevice.find((entry) => entry.eans.includes(code));
  const shared = {
    eventId: clock.newId(),
    code,
    packs: 1,
    ...(locationId === undefined ? {} : { locationId }),
    at: clock.now(),
  };
  const line: BasketLine =
    product === undefined
      ? { ...shared, name: code, newProduct: { code } }
      : {
          ...shared,
          name: product.name,
          productId: product.id,
          ...(product.foodId === undefined ? {} : { foodId: product.foodId }),
        };
  return { ok: true, basket: { ...basket, lines: [line, ...basket.lines] }, eventId: line.eventId };
}

/** Changes one line; the name of a new product is optional and falls back to the code. */
export function updateLine(
  basket: BasketDraft,
  eventId: string,
  update: (line: BasketLine) => BasketLine,
): BasketDraft {
  return {
    ...basket,
    lines: basket.lines.map((line) => (line.eventId === eventId ? update(line) : line)),
  };
}

/** The new product's name as typed; empty → named after its code. */
export function withNewName(line: BasketLine, typed: string): BasketLine {
  if (line.newProduct === undefined) return line;
  const name = typed.trim();
  const code = line.newProduct.code ?? line.code;
  const kept = { ...line.newProduct };
  delete kept.name;
  return {
    ...line,
    name: name === '' ? (code ?? line.name) : name.slice(0, 200),
    newProduct: {
      ...kept,
      ...(code === undefined ? {} : { code }),
      ...(name === '' ? {} : { name }),
    },
  };
}

/**
 * „Zu vorhandenem Produkt“ (V5): the unknown code of a new product goes to a product known on the
 * device; the server appends the code to it when the basket is booked.
 */
export function toExisting(line: BasketLine, product: Product): BasketLine {
  const code = line.newProduct?.code ?? line.code;
  const rest = { ...line };
  delete rest.newProduct;
  delete rest.foodId;
  return {
    ...rest,
    ...(code === undefined ? {} : { code }),
    name: product.name,
    productId: product.id,
    ...(product.foodId === undefined ? {} : { foodId: product.foodId }),
    addCode: true,
  };
}

/** Products on the device whose name contains the query (any case), by name (de); at most `max`. */
export function productsMatching(products: readonly Product[], query: string, max = 8): Product[] {
  const wanted = query.trim().toLocaleLowerCase('de');
  return products
    .filter((p) => p.name.toLocaleLowerCase('de').includes(wanted))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .slice(0, max);
}

export function removeLine(basket: BasketDraft, eventId: string): BasketDraft {
  return { ...basket, lines: basket.lines.filter((line) => line.eventId !== eventId) };
}

export type ConfirmResult =
  { ok: true; basket: Basket } | { ok: false; reason: 'empty' | 'too-many-baskets' };

/** The basket as it is booked; at most five wait unsent on a device. */
export function confirm(
  basket: BasketDraft,
  pending: readonly PendingChange[],
  now: string,
): ConfirmResult {
  if (basket.lines.length === 0) return { ok: false, reason: 'empty' };
  if (basketsToSend(pending).length >= MAX_UNSENT_BASKETS) {
    return { ok: false, reason: 'too-many-baskets' };
  }
  return { ok: true, basket: { ...basket, lines: [...basket.lines], confirmedAt: now } };
}

/**
 * The id to remove from `pending` to take a basket back: an open one, or a confirmed one that is
 * not sent yet. A sent basket is no longer on the device; it is corrected online with undo.
 */
export function takeBack(pending: readonly PendingChange[], basketId: string): string | undefined {
  const change = pending.find((entry) => entry.id === basketId && entry.area === 'pantry');
  if (change === undefined) return undefined;
  const open = draftBody.safeParse(change.body).success;
  return open || basketBody.safeParse(change.body).success ? change.id : undefined;
}

/** Keeps the open basket on the device; its id is the basket id. */
export async function storeDraft(
  store: LocalStore,
  basket: BasketDraft,
  createdAt: string,
): Promise<void> {
  await store.addPending({
    id: basket.basketId,
    area: 'pantry',
    createdAt,
    body: { kind: 'basket-draft', basket },
  });
}

/** Replaces the open basket by the confirmed one, in one write. */
export async function storeConfirmed(
  store: LocalStore,
  basket: Basket,
  createdAt: string,
): Promise<void> {
  await store.addPending({
    id: basket.basketId,
    area: 'pantry',
    createdAt,
    body: { kind: 'basket', basket },
  });
}

/**
 * Whether this code was in a basket confirmed in the last two days: on this device (unsent) or
 * bought with a basket according to the pantry snapshot (any device). Stock-in asks first then.
 */
export function inRecentBasket(
  code: string,
  pending: readonly PendingChange[],
  basketCodes: readonly { code: string; date: string }[],
  today: string,
): boolean {
  const from = addDays(today, -RECENT_BASKET_DAYS);
  const onDevice = basketsToSend(pending).some(
    ({ basket }) =>
      basket.origin === 'basket' &&
      basket.confirmedAt.slice(0, 10) >= from &&
      basket.lines.some((line) => line.code === code),
  );
  return onDevice || basketCodes.some((entry) => entry.code === code && entry.date >= from);
}

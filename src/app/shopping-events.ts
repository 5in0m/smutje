// Status events from devices: each one checked on its own, idempotent over `eventId`, the accepted ones in one write together with the purchases and pantry items they book (ADR-011, ADR-013, ADR-017).
import type { DeviceEvent, EventRejection, EventResult } from '../domain/contract/shopping.ts';
import { planBooking } from '../domain/model/booking.ts';
import {
  idSchema,
  type ShoppingEvent,
  type ShoppingEventVia,
  type ShoppingList,
} from '../domain/model/schema.ts';
import { canTransition, lineState } from '../domain/model/shopping.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { listProducts } from './products.ts';
import { getSettings } from './settings.ts';
import { getCurrentList, listEvents } from './shopping.ts';

/**
 * Why an event cannot be taken, or `undefined`. `basedOn` must be an event of the same line; with
 * `resolves`, `basedOn` and `resolves` together are exactly the current heads, and the status is
 * that of a head or a step from one; `again` only when resolving with `bought`; `storeId` only with
 * `planned`, which then may follow `planned` (ADR-014).
 */
function rejection(
  event: DeviceEvent,
  lineEvents: readonly ShoppingEvent[],
): EventRejection | undefined {
  // A store only goes with `planned`: „Anderswo planen“ (ADR-014).
  if (event.storeId !== undefined && event.status !== 'planned') return 'bad-transition';
  const based = event.basedOn === null ? undefined : lineEvents.find((e) => e.id === event.basedOn);
  if (event.basedOn !== null && based === undefined) return 'unknown-basedOn';
  if (event.resolves !== undefined) {
    const heads = lineState(lineEvents).heads;
    const named = [event.basedOn, ...event.resolves];
    const exact =
      new Set(named).size === named.length &&
      named.length === heads.length &&
      heads.every((head) => named.includes(head.id));
    if (!exact) return 'stale-resolve';
    const fits = heads.some(
      (head) => head.status === event.status || canTransition(head.status, event.status),
    );
    return fits ? undefined : 'bad-transition';
  }
  if (event.again === true) return 'bad-transition';
  const toStore = event.storeId !== undefined;
  return canTransition(based?.status ?? 'planned', event.status, toStore)
    ? undefined
    : 'bad-transition';
}

export interface Booked {
  purchases: number;
  pantryItems: number;
}

/** Purchases (id = event id) and pantry items the accepted events book, as write ops (ADR-011). */
function bookingOps(
  store: DocumentStore,
  ctx: CommandContext,
  list: ShoppingList,
  accepted: readonly ShoppingEvent[],
  eventsBefore: readonly ShoppingEvent[],
): { ops: WriteOp[]; booked: Booked } {
  const existingPurchaseIds = new Set(
    [...eventsBefore, ...accepted]
      .filter((event) => event.status === 'bought' && store.get('purchase', event.id) !== undefined)
      .map((event) => event.id),
  );
  const { purchases, pantryItems } = planBooking({
    accepted,
    eventsBefore,
    list,
    products: listProducts(store).products.map((entry) => entry.product),
    foods: listFoods(store).foods.map((entry) => entry.food),
    pantry: listPantry(store).items.map((entry) => entry.item),
    settings: getSettings(store),
    today: ctx.now.slice(0, 10),
    existingPurchaseIds,
  });
  const ops: WriteOp[] = [
    ...purchases.map((purchase): WriteOp => ({
      type: 'put',
      kind: 'purchase',
      id: purchase.id,
      expectedVersion: null,
      data: purchase,
    })),
    ...pantryItems.map((item): WriteOp => {
      const id = ctx.newId();
      return { type: 'put', kind: 'pantry-item', id, expectedVersion: null, data: { id, ...item } };
    }),
  ];
  return { ops, booked: { purchases: purchases.length, pantryItems: pantryItems.length } };
}

/**
 * One rejected event does not stop the others; later events may build on earlier ones of the same
 * batch. `via` and `command` are for events the server makes itself (`checkLines`, T8). Events, purchases and pantry items go in one write, so undo takes them back together.
 */
export function sendShoppingEvents(
  store: DocumentStore,
  ctx: CommandContext,
  events: readonly DeviceEvent[],
  options: { via?: ShoppingEventVia; command?: string } = {},
): CommandResult<{ results: EventResult[]; tx: number | null; booked: Booked }> {
  const current = getCurrentList(store);
  const keys = new Set(current?.list.lines.map((line) => line.key));
  const known = current === undefined ? [] : listEvents(store, current.list.id).map((e) => e.event);
  const accepted: ShoppingEvent[] = [];
  const results: EventResult[] = [];
  const by = idSchema.safeParse(ctx.by).success ? { by: ctx.by } : {};
  for (const event of events) {
    const eventId = event.id;
    if (
      store.get('shopping-event', eventId) !== undefined ||
      accepted.some((e) => e.id === eventId)
    ) {
      results.push({ eventId, result: 'duplicate' });
      continue;
    }
    const reason =
      current === undefined || event.listId !== current.list.id
        ? 'unknown-list'
        : !keys.has(event.key)
          ? 'unknown-line'
          : rejection(
              event,
              [...known, ...accepted].filter((e) => e.key === event.key),
            );
    if (reason !== undefined) {
      results.push({ eventId, result: 'rejected', reason });
      continue;
    }
    const via = options.via === undefined ? {} : { via: options.via };
    accepted.push({ ...event, ...by, ...via, receivedAt: ctx.now });
    results.push({ eventId, result: 'accepted' });
  }
  if (current === undefined || accepted.length === 0) {
    return { ok: true, value: { results, tx: null, booked: { purchases: 0, pantryItems: 0 } } };
  }
  const { ops, booked } = bookingOps(store, ctx, current.list, accepted, known);
  const result = store.write(
    { command: options.command ?? 'shopping.send-events', by: ctx.by, at: ctx.now },
    [
      ...accepted.map((event): WriteOp => ({
        type: 'put',
        kind: 'shopping-event',
        id: event.id,
        expectedVersion: null,
        data: event,
      })),
      ...ops,
    ],
  );
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { results, tx: result.tx, booked } };
}

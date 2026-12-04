// Use cases of stock-in and the basket: find a product by its barcode and book a list of scanned lines as purchases and pantry items in one command, ticking off the shopping list (ADR-012, ADR-026, ADR-028, ADR-038).
import { MAX_BASKET_CODES } from '../domain/contract/pantry.ts';
import type { ProductEntry } from '../domain/contract/products.ts';
import type { BasketPhoto } from '../domain/contract/stock-in.ts';
import { parseScan } from '../domain/model/ean.ts';
import type { Finding } from '../domain/model/result.ts';
import type { Photo } from '../domain/model/photo.ts';
import {
  idSchema,
  purchaseSchema,
  type Product,
  type ShoppingEvent,
} from '../domain/model/schema.ts';
import { matchBasketToList } from '../domain/model/basket-shopping.ts';
import { RECENT_BASKET_DAYS, type Basket, type BasketLine } from '../domain/model/basket.ts';
import { lineState } from '../domain/model/shopping.ts';
import { planStockIn } from '../domain/model/stock-in.ts';
import { addDays } from '../domain/model/week.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { listProducts } from './products.ts';
import { photoPut, readPhoto } from './photos.ts';
import { getSettings } from './settings.ts';
import { getCurrentList, listEvents } from './shopping.ts';

export interface StockInBooked {
  booked: { purchases: number; pantryItems: number };
  products: { eventId: string; productId: string; merged?: true; codeTaken?: true }[];
  tx: number | null;
}

/** The product with this code in normal form; raw text is normalized first. Reads only. */
export function findProductByCode(store: DocumentStore, code: string): ProductEntry | undefined {
  const scan = parseScan(code);
  if (!scan.ok) return undefined;
  return listProducts(store).products.find((entry) => entry.product.eans.includes(scan.code));
}

/**
 * Codes of the products bought with a basket from `today − 2 days` on, newest first, each code once;
 * stock-in on any device asks before booking them again.
 */
export function recentBasketCodes(
  store: DocumentStore,
  today: string,
): { code: string; date: string }[] {
  const from = addDays(today, -RECENT_BASKET_DAYS);
  const eans = new Map(listProducts(store).products.map((e) => [e.product.id, e.product.eans]));
  const purchases = store
    .list('purchase')
    .flatMap((doc) => {
      const parsed = purchaseSchema.safeParse(doc.data);
      return parsed.success ? [parsed.data] : [];
    })
    .filter((purchase) => purchase.origin === 'basket' && purchase.date >= from)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const codes = new Map<string, string>();
  for (const purchase of purchases) {
    for (const code of eans.get(purchase.productId ?? '') ?? []) {
      if (!codes.has(code)) codes.set(code, purchase.date);
    }
  }
  return [...codes].slice(0, MAX_BASKET_CODES).map(([code, date]) => ({ code, date }));
}

/** Codes must be in normal form; foods and locations must exist. */
export function findingsOf(store: DocumentStore, basket: Pick<Basket, 'lines'>): Finding[] {
  const foods = new Set(listFoods(store).foods.map((entry) => entry.food.id));
  const locations = new Set(getSettings(store).locations.map((location) => location.id));
  const findings: Finding[] = [];
  basket.lines.forEach((line, i) => {
    const at = `lines.${String(i)}`;
    for (const [key, code] of [
      ['code', line.code],
      ['newProduct.code', line.newProduct?.code],
    ] as const) {
      if (code === undefined) continue;
      const scan = parseScan(code);
      if (!scan.ok || scan.code !== code) {
        findings.push({ level: 'error', path: `${at}.${key}`, code: 'bad-code' });
      }
    }
    if (line.foodId !== undefined && !foods.has(line.foodId)) {
      findings.push({ level: 'error', path: `${at}.foodId`, code: 'unknown-food' });
    }
    if (line.locationId !== undefined && !locations.has(line.locationId)) {
      findings.push({ level: 'error', path: `${at}.locationId`, code: 'unknown-location' });
    }
  });
  return findings;
}

/**
 * Events `bought` with `via: 'basket'` for the planned lines of the current list that the booked
 * lines hit; they never book again (ADR-028). `basedOn` is the only head of the line, or `null`.
 */
function shoppingOps(
  store: DocumentStore,
  ctx: CommandContext,
  lines: readonly BasketLine[],
  productIds: ReadonlyMap<string, string>,
  products: readonly Product[],
): WriteOp[] {
  const current = getCurrentList(store);
  if (current === undefined || lines.length === 0) return [];
  const events = listEvents(store, current.list.id).map((entry) => entry.event);
  const hits = matchBasketToList({ lines, list: current.list, events, productIds, products });
  const by = idSchema.safeParse(ctx.by).success ? { by: ctx.by } : {};
  return hits.map(({ key, eventId }): WriteOp => {
    const { heads } = lineState(events.filter((event) => event.key === key));
    const event: ShoppingEvent = {
      id: ctx.newId(),
      listId: current.list.id,
      key,
      basedOn: heads.length === 1 ? (heads[0]?.id ?? null) : null,
      status: 'bought',
      via: 'basket',
      at: lines.find((line) => line.eventId === eventId)?.at ?? ctx.now,
      ...by,
      receivedAt: ctx.now,
    };
    return {
      type: 'put',
      kind: 'shopping-event',
      id: event.id,
      expectedVersion: null,
      data: event,
    };
  });
}

/**
 * Command `pantry.book-basket`: new products, purchases, pantry items and the ticked-off lines of the
 * shopping list in one write. A new product whose code exists already (another device sent it first)
 * is merged into that one and reported with `merged`. Sending the same basket again books nothing
 * and names the same products, read back from the purchases. A line with `addCode` gives its code to
 * its product in the same write; a code of another product is left out and reported with `codeTaken`.
 */
export function bookBasket(
  store: DocumentStore,
  ctx: CommandContext,
  basket: Basket,
  photos: readonly BasketPhoto[] = [],
): CommandResult<StockInBooked> {
  const findings = findingsOf(store, basket);
  const photoOf = new Map<string, Photo>();
  for (const [index, sent] of photos.entries()) {
    const read = readPhoto(ctx.newId(), sent.base64);
    if (read.ok) photoOf.set(sent.pendingId, read.photo);
    else findings.push({ level: 'error', path: `photos.${String(index)}`, code: read.reason });
  }
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const existingPurchaseIds = new Set(
    basket.lines
      .map((line) => line.eventId)
      .filter((eventId) => store.get('purchase', eventId) !== undefined),
  );
  const newProductIds = new Map(
    basket.lines
      .filter((line) => line.newProduct !== undefined && !existingPurchaseIds.has(line.eventId))
      .map((line) => [line.eventId, ctx.newId()]),
  );
  const entries = listProducts(store).products;
  const known = entries.map((entry) => entry.product);
  const planned = planStockIn({
    lines: basket.lines,
    origin: basket.origin,
    products: known,
    foods: listFoods(store).foods.map((entry) => entry.food),
    settings: getSettings(store),
    today: ctx.now.slice(0, 10),
    existingPurchaseIds,
    newProductIds,
  });
  const productOfLine = (eventId: string): string | undefined =>
    planned.purchases.find((purchase) => purchase.id === eventId)?.productId ??
    purchaseSchema.safeParse(store.get('purchase', eventId)?.data).data?.productId;
  const createdIds = new Set(planned.products.map((product) => product.id));
  const taken = new Set(planned.codeTaken);
  const products = basket.lines.flatMap((line): StockInBooked['products'] => {
    if (taken.has(line.eventId)) {
      const productId = productOfLine(line.eventId);
      return productId === undefined
        ? []
        : [{ eventId: line.eventId, productId, codeTaken: true as const }];
    }
    const productId = line.newProduct === undefined ? undefined : productOfLine(line.eventId);
    if (productId === undefined) return [];
    const merged = !existingPurchaseIds.has(line.eventId) && !createdIds.has(productId);
    return [{ eventId: line.eventId, productId, ...(merged ? { merged: true as const } : {}) }];
  });
  const versionOf = (id: string): number | null =>
    entries.find((entry) => entry.product.id === id)?.version ?? null;
  const booked = { purchases: planned.purchases.length, pantryItems: planned.pantryItems.length };
  if (planned.purchases.length === 0) return { ok: true, value: { booked, products, tx: null } };
  const ops: WriteOp[] = [
    ...planned.products.map((product): WriteOp => ({
      type: 'put',
      kind: 'product',
      id: product.id,
      expectedVersion: null,
      data: product,
    })),
    ...planned.changed.map((product): WriteOp => ({
      type: 'put',
      kind: 'product',
      id: product.id,
      expectedVersion: versionOf(product.id),
      data: product,
    })),
    ...planned.purchases.map((purchase): WriteOp => ({
      type: 'put',
      kind: 'purchase',
      id: purchase.id,
      expectedVersion: null,
      data: purchase,
    })),
    ...planned.pantryItems.flatMap((item, index): WriteOp[] => {
      const id = ctx.newId();
      // Pantry items follow the purchases one by one; the purchase id is the line's event id.
      const eventId = planned.purchases[index]?.id;
      const pendingId = basket.lines.find((line) => line.eventId === eventId)?.photoPendingId;
      const photo = pendingId === undefined ? undefined : photoOf.get(pendingId);
      const data = { id, ...item, ...(photo === undefined ? {} : { photoId: photo.id }) };
      const put: WriteOp = { type: 'put', kind: 'pantry-item', id, expectedVersion: null, data };
      return photo === undefined ? [put] : [photoPut(photo), put];
    }),
    ...(basket.origin === 'basket'
      ? shoppingOps(
          store,
          ctx,
          basket.lines.filter((line) => !existingPurchaseIds.has(line.eventId)),
          new Map(
            planned.purchases.flatMap((p) =>
              p.productId === undefined ? [] : [[p.id, p.productId]],
            ),
          ),
          [...known, ...planned.products],
        )
      : []),
  ];
  const result = store.write({ command: 'pantry.book-basket', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { booked, products, tx: result.tx } };
}

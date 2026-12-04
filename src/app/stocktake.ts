// Use cases of the stocktake of one location: a preview that only reads, and the command `pantry.stocktake` that updates, drops and adds pantry items in one write, without a purchase (ADR-012, ADR-038).
import {
  planStocktake,
  type StocktakeDone,
  type StocktakePlan,
  type StocktakePreview,
  type StocktakeRequest,
} from '../domain/model/stocktake.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFoods } from './foods.ts';
import { listPantry } from './pantry.ts';
import { photoDeleteOps } from './photos.ts';
import { listProducts } from './products.ts';
import { getSettings } from './settings.ts';
import { findingsOf } from './stock-in.ts';

/** The plan for a request, or findings when the location, a food or a code does not fit. */
function planOf(
  store: DocumentStore,
  ctx: CommandContext,
  request: StocktakeRequest,
): CommandResult<StocktakePlan> {
  const settings = getSettings(store);
  const findings = findingsOf(store, { lines: request.added });
  if (!settings.locations.some((location) => location.id === request.locationId)) {
    findings.push({ level: 'error', path: 'locationId', code: 'unknown-location' });
  }
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const plan = planStocktake({
    ...request,
    current: listPantry(store).items.map((entry) => entry.item),
    products: listProducts(store).products.map((entry) => entry.product),
    foods: listFoods(store).foods.map((entry) => entry.food),
    settings,
    newProductIds: new Map(
      request.added
        .filter((line) => line.newProduct !== undefined)
        .map((line) => [line.eventId, ctx.newId()]),
    ),
  });
  return { ok: true, value: plan };
}

/** What `pantry.stocktake` would do; reads only. */
export function previewStocktake(
  store: DocumentStore,
  ctx: CommandContext,
  request: StocktakeRequest,
): CommandResult<StocktakePreview> {
  const planned = planOf(store, ctx, request);
  if (!planned.ok) return planned;
  const { remove, update, create } = planned.value;
  const named = (item: { id: string; name: string }) => ({ id: item.id, name: item.name });
  return {
    ok: true,
    value: {
      remove: remove.map(named),
      update: update.map(named),
      create: create.map((item) => ({ name: item.name })),
    },
  };
}

/** Command `pantry.stocktake`: one write, undoable; the photos of dropped items go with them. */
export function stocktake(
  store: DocumentStore,
  ctx: CommandContext,
  request: StocktakeRequest,
): CommandResult<StocktakeDone> {
  const planned = planOf(store, ctx, request);
  if (!planned.ok) return planned;
  const { update, remove, create, products, changed } = planned.value;
  const pantryVersion = new Map(listPantry(store).items.map((e) => [e.item.id, e.version]));
  const productVersion = new Map(
    listProducts(store).products.map((e) => [e.product.id, e.version]),
  );
  const ops: WriteOp[] = [
    ...products.map((product): WriteOp => ({
      type: 'put',
      kind: 'product',
      id: product.id,
      expectedVersion: null,
      data: product,
    })),
    ...changed.map((product): WriteOp => ({
      type: 'put',
      kind: 'product',
      id: product.id,
      expectedVersion: productVersion.get(product.id) ?? null,
      data: product,
    })),
    ...update.map((item): WriteOp => ({
      type: 'put',
      kind: 'pantry-item',
      id: item.id,
      expectedVersion: pantryVersion.get(item.id) ?? null,
      data: item,
    })),
    ...remove.flatMap((item): WriteOp[] => [
      {
        type: 'delete',
        kind: 'pantry-item',
        id: item.id,
        expectedVersion: pantryVersion.get(item.id) ?? 0,
      },
      ...photoDeleteOps(store, item.photoId),
    ]),
    ...create.map((item): WriteOp => {
      const id = ctx.newId();
      return { type: 'put', kind: 'pantry-item', id, expectedVersion: null, data: { id, ...item } };
    }),
  ];
  const counts = { removed: remove.length, updated: update.length, created: create.length };
  if (ops.length === 0) return { ok: true, value: { ...counts, tx: null } };
  const result = store.write({ command: 'pantry.stocktake', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { ...counts, tx: result.tx } };
}

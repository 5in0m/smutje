// Stocktake of one location: ticked items stay (changed amount or date updates them), unticked ones all drop out (since V10 also a former „Immer da“, ADR-053), scanned lines come in without a purchase (ADR-012, ADR-026, ADR-028).
import { z } from 'zod';
import { basketLineSchema, type BasketLine } from './basket.ts';
import { planStockIn } from './stock-in.ts';
import {
  idSchema,
  localDateSchema,
  slugSchema,
  unitSchema,
  type Food,
  type PantryItem,
  type Product,
  type Settings,
} from './schema.ts';

export const MAX_KEPT = 500;

/** A ticked item; a missing amount, unit or date stays as it was. */
export const keptItemSchema = z.strictObject({
  id: idSchema,
  amount: z.number().positive().max(100000).optional(),
  unit: unitSchema.optional(),
  bestBefore: localDateSchema.optional(),
});
export type KeptItem = z.infer<typeof keptItemSchema>;

/** Body of `POST /api/pantry/stocktake` and of its preview. */
export const stocktakeRequest = z.strictObject({
  locationId: slugSchema,
  kept: z.array(keptItemSchema).max(MAX_KEPT),
  added: z.array(basketLineSchema).max(200),
});
export type StocktakeRequest = z.infer<typeof stocktakeRequest>;

/** What a stocktake would change, by name; nothing is written for it. */
export const stocktakePreviewResponse = z.strictObject({
  remove: z.array(z.strictObject({ id: idSchema, name: z.string() })).max(5000),
  update: z.array(z.strictObject({ id: idSchema, name: z.string() })).max(5000),
  create: z.array(z.strictObject({ name: z.string() })).max(200),
});
export type StocktakePreview = z.infer<typeof stocktakePreviewResponse>;

export const stocktakeResponse = z.strictObject({
  removed: z.int().min(0),
  updated: z.int().min(0),
  created: z.int().min(0),
  tx: z.int().min(1).nullable(),
});
export type StocktakeDone = z.infer<typeof stocktakeResponse>;

export interface StocktakePlan {
  update: PantryItem[];
  remove: PantryItem[];
  create: Omit<PantryItem, 'id'>[];
  /** New products from unknown codes, and known products that got a code from a line. */
  products: Product[];
  changed: Product[];
}

/** Applies what the user changed on a ticked item; a missing field stays as it was. */
function withChanges(item: PantryItem, kept: KeptItem): PantryItem {
  return {
    ...item,
    ...(kept.amount === undefined ? {} : { amount: kept.amount }),
    ...(kept.unit === undefined ? {} : { unit: kept.unit }),
    ...(kept.bestBefore === undefined ? {} : { bestBefore: kept.bestBefore }),
  };
}

/** What a stocktake of `locationId` writes. Only items of that location count; no purchase is made. */
export function planStocktake(input: {
  locationId: string;
  current: readonly PantryItem[];
  kept: readonly KeptItem[];
  added: readonly BasketLine[];
  products: readonly Product[];
  foods: readonly Food[];
  settings: Settings;
  newProductIds: ReadonlyMap<string, string>;
}): StocktakePlan {
  const here = input.current.filter((item) => item.locationId === input.locationId);
  const keptById = new Map(input.kept.map((kept) => [kept.id, kept]));
  const update: PantryItem[] = [];
  const remove: PantryItem[] = [];
  for (const item of here) {
    const kept = keptById.get(item.id);
    if (kept === undefined) {
      remove.push(item);
      continue;
    }
    const next = withChanges(item, kept);
    if (JSON.stringify(next) !== JSON.stringify(item)) update.push(next);
  }
  const booked = planStockIn({
    lines: input.added.map((line) => ({ ...line, locationId: input.locationId })),
    origin: 'stock-in',
    products: input.products,
    foods: input.foods,
    settings: input.settings,
    today: '1970-01-01', // only the dropped purchases carry it
    existingPurchaseIds: new Set(),
    newProductIds: input.newProductIds,
  });
  return {
    update,
    remove,
    create: booked.pantryItems,
    products: booked.products,
    changed: booked.changed,
  };
}

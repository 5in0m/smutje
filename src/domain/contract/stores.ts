// Request and answer formats of stores, shared by server and interface, also setting where a food or product is bought (L3) (ARCHITECTURE.md §5, ADR-014).
import { z } from 'zod';
import { MAX_STORES, storeSchema } from '../model/schema.ts';

const version = z.number().int().min(1);

export const storeEntrySchema = z.strictObject({ store: storeSchema, version });
export const storeListResponse = z.strictObject({
  stores: z.array(storeEntrySchema).max(MAX_STORES),
  invalid: z.number().int().min(0),
});
/** `store` is checked by the command, so that its findings name paths inside the store; no `id` when creating. */
export const createStoreRequest = z.strictObject({ store: z.unknown() });
export const updateStoreRequest = z.strictObject({ store: z.unknown(), version });
/** Deleting takes the version from the query (`?version=`), like products; a DELETE has no body. */

export const buyHereTargetSchema = z.strictObject({
  kind: z.enum(['food', 'product']),
  id: z.string().min(1).max(100),
});
export const buyHereRequest = z.strictObject({
  target: buyHereTargetSchema,
  storeIds: z.array(z.string().min(1).max(100)).max(MAX_STORES),
});
export const buyHereResponse = z.strictObject({
  changed: z.number().int().min(0),
  tx: z.number().int().min(1).nullable(),
});

export type StoreEntry = z.infer<typeof storeEntrySchema>;
export type BuyHereTarget = z.infer<typeof buyHereTargetSchema>;
export type BuyHereRequest = z.infer<typeof buyHereRequest>;

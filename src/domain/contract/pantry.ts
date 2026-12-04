// Request and answer formats of the pantry, shared by server and interface (ARCHITECTURE.md §5, ADR-011, ADR-012, ADR-028).
import { z } from 'zod';
import { AI_FAILURES } from './ai.ts';
import { MAX_PANTRY_LINES } from '../model/pantry-text.ts';
import {
  eanSchema,
  localDateSchema,
  pantryItemSchema,
  settingsSchema,
  slugSchema,
  unitSchema,
} from '../model/schema.ts';
import { MAX_PRODUCTS, productEntrySchema } from './products.ts';
import { SNAPSHOT_FORMAT } from './sync.ts';

export const MAX_PANTRY = 5000;
export const MAX_BASKET_CODES = 2000;
const version = z.number().int().min(1);

export const pantryEntrySchema = z.strictObject({ item: pantryItemSchema, version });
export const pantryListResponse = z.strictObject({
  items: z.array(pantryEntrySchema).max(MAX_PANTRY),
  invalid: z.number().int().min(0),
});
/** `item` is checked by the command, so that its findings name paths inside the item; no `id` when creating. */
export const createPantryRequest = z.strictObject({ item: z.unknown() });
export const updatePantryRequest = z.strictObject({ item: z.unknown(), version });
/** Deleting takes the version from the query (`?version=`), like recipes; a DELETE has no body. */
/** K9: merges the equal entries of one location. */
export const mergePantryRequest = z.strictObject({ locationId: slugSchema });
export const mergePantryResponse = z.strictObject({
  merged: z.int().min(1),
  tx: z.int().min(1),
});
export const pantrySnapshotResponse = z.strictObject({
  format: z.literal(SNAPSHOT_FORMAT),
  seq: z.int().min(0),
  settings: settingsSchema,
  items: z.array(pantryEntrySchema).max(MAX_PANTRY),
  invalid: z.number().int().min(0),
  // Products travel with the pantry (K1, ADR-012); copies stored on a device before K1 have none.
  products: z.array(productEntrySchema).max(MAX_PRODUCTS).default([]),
  // Codes bought with a basket in the last days, for „Schon beim Einkauf erfasst“ (V4, ADR-028).
  basketCodes: z
    .array(z.strictObject({ code: eanSchema, date: localDateSchema }))
    .max(MAX_BASKET_CODES)
    .default([]),
});

export const MAX_PANTRY_TEXT = 5000;
export const MAX_PANTRY_CORRECTIONS = 200;

export const pantryTextPreviewRequest = z.strictObject({ text: z.string().max(MAX_PANTRY_TEXT) });
/** Every item is checked by the command like a single new item; `corrections` teach the food matching. */
export const pantryTextCommitRequest = z.strictObject({
  items: z.array(z.unknown()).max(MAX_PANTRY_LINES),
  corrections: z
    .array(z.strictObject({ text: z.string().min(1).max(200), foodId: slugSchema }))
    .max(MAX_PANTRY_CORRECTIONS),
});
export const pantryTextItemSchema = z.strictObject({
  name: z.string().min(1).max(200),
  foodId: slugSchema.nullable(),
  via: z.enum(['learned', 'rule', 'ai']).nullable(),
  amount: z.number().positive().max(100000).optional(),
  unit: unitSchema.optional(),
  bestBefore: localDateSchema.optional(),
  locationId: slugSchema,
  inPantry: z.string().max(200).optional(),
});
export const pantryTextPreviewResponse = z.strictObject({
  items: z.array(pantryTextItemSchema).max(MAX_PANTRY_LINES),
  ai: z.strictObject({
    used: z.boolean(),
    failed: z.enum(AI_FAILURES).optional(),
    costMicroUsd: z.int().min(0),
  }),
});
export const pantryTextCommitResponse = z.strictObject({
  created: z.int().min(0),
  tx: z.int().min(1).nullable(),
});
export type PantryTextItem = z.infer<typeof pantryTextItemSchema>;
export type PantryTextPreview = z.infer<typeof pantryTextPreviewResponse>;

export type PantryEntry = z.infer<typeof pantryEntrySchema>;
export type PantrySnapshot = z.infer<typeof pantrySnapshotResponse>;

/** „Vorrat auf null“ (G3): `used` empties the pantry only; `all` also deletes purchases and waste. */
export const pantryResetRequest = z.strictObject({ mode: z.enum(['used', 'all']) });
export const pantryResetResponse = z.strictObject({
  items: z.int().min(0),
  purchases: z.int().min(0),
  waste: z.int().min(0),
  tx: z.int().min(1).nullable(),
});
export type PantryResetMode = z.infer<typeof pantryResetRequest>['mode'];

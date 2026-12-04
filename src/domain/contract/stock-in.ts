// Request and answer formats of stock-in: product by barcode and booking a list of scanned lines, shared by server and interface (ADR-012, ADR-026, ADR-028, ADR-038).
import { z } from 'zod';
import { idSchema } from '../model/schema.ts';
import { basketSchema } from '../model/basket.ts';
import { MAX_PENDING_PHOTOS, MAX_PHOTO_BASE64 } from '../model/photo.ts';
import { productEntrySchema } from './products.ts';

/** A photo that waited on the device; `pendingId` is the `photoPendingId` of its line (ADR-038). */
export const basketPhotoSchema = z.strictObject({
  pendingId: z.uuid(),
  base64: z.string().max(MAX_PHOTO_BASE64),
});
export type BasketPhoto = z.infer<typeof basketPhotoSchema>;
/** Whole body of a basket with ten photos. */
export const MAX_BASKET_BODY_BYTES = 15_000_000;

/** A body without `origin` comes from an app before V4 and counts as stock-in (ADR-028). */
export const bookBasketRequest = basketSchema.extend({
  origin: basketSchema.shape.origin.default('stock-in'),
  photos: z.array(basketPhotoSchema).max(MAX_PENDING_PHOTOS).optional(),
});
export const productByCodeResponse = productEntrySchema;
/** `tx: null` = every line was booked before, nothing was written. */
export const bookBasketResponse = z.strictObject({
  booked: z.strictObject({ purchases: z.int().min(0), pantryItems: z.int().min(0) }),
  /**
   * `merged`: the new product of this line already existed, e.g. from another device (ADR-028).
   * `codeTaken`: the code of an `addCode` line belongs to another product; booked without it (V5).
   */
  products: z
    .array(
      z.strictObject({
        eventId: z.uuid(),
        productId: idSchema,
        merged: z.literal(true).optional(),
        codeTaken: z.literal(true).optional(),
      }),
    )
    .max(200),
  tx: z.int().min(1).nullable(),
});
export type BookBasketResponse = z.infer<typeof bookBasketResponse>;

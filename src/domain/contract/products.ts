// Request and answer formats of products with pack and price history, shared by server and interface (ARCHITECTURE.md §5, ADR-012).
import { z } from 'zod';
import {
  centsSchema,
  eanSchema,
  idSchema,
  packSchema,
  productSchema,
  slugSchema,
} from '../model/schema.ts';

export const MAX_PRODUCTS = 5000;
const version = z.number().int().min(1);

export const productEntrySchema = z.strictObject({ product: productSchema, version });
export const productListResponse = z.strictObject({
  products: z.array(productEntrySchema).max(MAX_PRODUCTS),
  invalid: z.number().int().min(0),
});
/** `product` is checked by the command, so that its findings name paths inside the product; no `id` and no `prices` when creating; `cents` starts the price history. */
export const createProductRequest = z.strictObject({
  product: z.unknown(),
  cents: centsSchema.optional(),
});
/** Changes name, food, barcodes and pack; `prices` only through `setPriceRequest`. */
export const updateProductRequest = z.strictObject({ product: z.unknown(), version });
/** `cents` starts the price history of a new product. */
export const setPriceRequest = z.strictObject({ cents: centsSchema, version });
/** Adds one barcode as it was scanned or typed; the command brings it into normal form (V5). */
export const addEanRequest = z.strictObject({ code: z.string().max(200), version });
/** `tx: null` = the price (or the barcode) was the same as now, nothing was written. */
export const setPriceResponse = z.strictObject({
  id: idSchema,
  version,
  tx: z.int().min(1).nullable(),
});
/** Deleting takes the version from the query (`?version=`), like the pantry; a DELETE has no body. */

export type ProductEntry = z.infer<typeof productEntrySchema>;

/** Preview of a lookup at Open Food Facts, Open Beauty Facts or Open Products Facts (V6, ADR-027, V15); `foodId: null` = no suggestion; `quantity` is the text as found. */
export const lookupPreviewResponse = z.strictObject({
  code: eanSchema,
  name: z.string().min(1).max(200).optional(),
  brand: z.string().min(1).max(500).optional(),
  quantity: z.string().min(1).max(500).optional(),
  pack: packSchema.optional(),
  foodId: slugSchema.nullable(),
  via: z.enum(['rule', 'learned']).optional(),
  /** Which service knew the code (V15, ADR-062). */
  source: z.enum(['off', 'obf', 'opf']).optional(),
});
/** Lookup by a code alone, without a stored product (V13, ADR-056). */
export const codeLookupRequest = z.strictObject({ code: eanSchema });
/** Only the fields the user left ticked. */
export const applyLookupRequest = z.strictObject({
  version,
  name: z.string().trim().min(1).max(200).optional(),
  pack: packSchema.optional(),
  foodId: slugSchema.optional(),
});

export type LookupPreview = z.infer<typeof lookupPreviewResponse>;
export type ApplyLookupRequest = z.infer<typeof applyLookupRequest>;

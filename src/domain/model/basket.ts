// The basket format: scanned lines from a device, booked in one go as purchases and pantry items, in the shop („Korb“) or at home („Einlagern“) (ADR-026, ADR-028).
import { z } from 'zod';
import {
  eanSchema,
  idSchema,
  localDateSchema,
  packSchema,
  slugSchema,
  unitSchema,
} from './schema.ts';
import { PACK_UNITS } from './units.ts';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const amount = z.number().positive().max(100000);

export const MAX_BASKET_LINES = 200;
/** Days a basket counts as „just bought“ for stock-in at home. */
export const RECENT_BASKET_DAYS = 2;
export const BASKET_ORIGINS = ['basket', 'stock-in'] as const;

export const basketLineSchema = z.strictObject({
  eventId: z.uuid(), // from the device; becomes the id of the purchase
  code: eanSchema.optional(), // normal form
  productId: idSchema.optional(), // known product on the device
  newProduct: z
    .strictObject({
      name: text(1, 200).optional(),
      code: eanSchema.optional(),
      packUnit: z.enum(PACK_UNITS).optional(), // K4: what the product is in the shop
      pack: packSchema.optional(), // K4: its fill
    })
    .optional(),
  name: text(1, 200), // display; an unknown code without a name: the code
  foodId: slugSchema.optional(),
  packs: z.int().min(1).max(1000).optional(),
  amount: amount.optional(),
  unit: unitSchema.optional(),
  locationId: slugSchema.optional(), // missing = suggestion from the aisle when booking
  bestBefore: localDateSchema.optional(),
  addCode: z.boolean().optional(), // V5: `code` goes to the product `productId`
  photoPendingId: z.uuid().optional(), // V7: photo still in `pending`
  at: z.iso.datetime(), // device clock, display only
});
export const basketSchema = z.strictObject({
  basketId: z.uuid(),
  origin: z.enum(BASKET_ORIGINS),
  lines: z.array(basketLineSchema).min(1).max(MAX_BASKET_LINES),
  confirmedAt: z.iso.datetime(), // device clock
});
export type BasketLine = z.infer<typeof basketLineSchema>;
export type Basket = z.infer<typeof basketSchema>;
export type BasketOrigin = (typeof BASKET_ORIGINS)[number];

/** The body that books these lines. */
export function basketFor(
  lines: readonly BasketLine[],
  origin: BasketOrigin,
  basketId: string,
  confirmedAt: string,
): Basket {
  return { basketId, origin, lines: [...lines], confirmedAt };
}

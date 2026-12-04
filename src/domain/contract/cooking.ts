// Request and answer formats of „Gekocht“: the proposal what leaves the pantry, and the confirmed amounts; also for a recipe that is not on the plan (ARCHITECTURE.md §7, ADR-011, ADR-045).
import { z } from 'zod';
import { idSchema, localDateSchema, slugSchema, unitSchema } from '../model/schema.ts';

const version = z.int().min(1);
const amount = z.number().positive().max(100_000);

export const consumeLineSchema = z.strictObject({
  ingredientName: z.string().min(1).max(200),
  foodId: slugSchema.optional(),
  amount: amount.optional(),
  unit: unitSchema.optional(),
  pantryItemId: idSchema.optional(),
  take: amount.optional(),
  shortBy: amount.optional(),
});
/** The proposal for one plan entry; `version` is that of the entry, sent back with the confirmation. */
export const cookingPreviewResponse = z.strictObject({
  version,
  cooked: z.boolean(),
  persons: z.int().min(1).max(100),
  date: localDateSchema,
  /** „Vorgekocht“ at the entry: „Gegessen“ then takes only portions and no line is proposed (J4). */
  prepared: z.boolean(),
  lines: z.array(consumeLineSchema).max(500),
  /** Names of ingredients without a food, so nothing was taken for them. */
  unmatched: z.array(z.string().min(1).max(200)).max(50),
});
/** The amounts the user confirmed, each in the unit of its pantry item; an empty list only marks the entry. */
export const cookedRequest = z.strictObject({
  version,
  takes: z.array(z.strictObject({ pantryItemId: idSchema, take: amount })).max(500),
  /** „Rest aufheben“: portions that stay as a pantry item (V9). */
  leftoverPortions: z.int().min(1).max(50).optional(),
});
/** „Gekocht zurücknehmen“: the version of the entry as the device knows it. */
export const uncookedRequest = z.strictObject({ version });
export const cookedResponse = z.strictObject({ version, tx: z.int().min(1) });

/** The proposal for a recipe that is not on the plan (P23). */
export const recipeCookingPreviewResponse = cookingPreviewResponse.omit({
  version: true,
  cooked: true,
  persons: true,
  date: true,
  prepared: true,
});
/** „Gekocht“ for a recipe that is not on the plan: a cooked entry for `date`/`mealId` is created in the same write (ADR-045). */
export const cookNowRequest = z.strictObject({
  date: localDateSchema,
  mealId: slugSchema,
  persons: z.int().min(1).max(100),
  multiple: z.number().min(0.25).max(20).optional(),
  takes: z.array(z.strictObject({ pantryItemId: idSchema, take: amount })).max(500),
  leftoverPortions: z.int().min(1).max(50).optional(),
});
export const cookNowResponse = z.strictObject({ id: idSchema, version, tx: z.int().min(1) });

const takes = z.array(z.strictObject({ pantryItemId: idSchema, take: amount })).max(500);
/** „Vorgekocht“ at a plan entry: the confirmed takes, the portions of the dish and where it goes (J4, ADR-064). */
export const preparedRequest = z.strictObject({
  version,
  takes,
  portions: z.int().min(1).max(50),
  locationId: slugSchema,
});
export const unpreparedRequest = z.strictObject({ version });
/** „Vorgekocht“ for a recipe that is not on the plan: only the dish in the pantry, no plan entry. */
export const prepareNowRequest = preparedRequest.omit({ version: true });
export const prepareNowResponse = z.strictObject({ itemId: idSchema, tx: z.int().min(1) });

export type CookingPreview = z.infer<typeof cookingPreviewResponse>;
export type RecipeCookingPreview = z.infer<typeof recipeCookingPreviewResponse>;

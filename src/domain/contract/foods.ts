// Request and answer formats of the foods in the database, shared by server and interface (ARCHITECTURE.md §5, ADR-022).
import { z } from 'zod';
import { MAX_FOOD_NAME } from '../ai/food-task.ts';
import { AI_FAILURES } from './ai.ts';
import {
  AISLES,
  allergenSchema,
  foodDietSchema,
  foodMeasuresSchema,
  foodSchema,
  idSchema,
  nutrientsSchema,
  slugSchema,
} from '../model/schema.ts';
import { MAX_FOODS } from './sync.ts';

const version = z.number().int().min(1);

export const foodEntrySchema = z.strictObject({ food: foodSchema, version });
export const foodListResponse = z.strictObject({
  foods: z.array(foodEntrySchema).max(MAX_FOODS),
  invalid: z.number().int().min(0),
});
export const foodResponse = foodEntrySchema;
/** The default of a catalog food, without version: it is no document. */
export const foodDefaultResponse = z.strictObject({ food: foodSchema });
/** `food` is checked by the command, so that its findings name paths inside the food. */
export const updateFoodRequest = z.strictObject({ food: z.unknown(), version });
export const resetFoodRequest = z.strictObject({ version });
/** Not `writeResponse` of recipes: there `id` must be a UUID, here it is a slug. */
export const foodWriteResponse = z.strictObject({ version, tx: z.number().int().min(1) });

/** `food` is checked by the command; the id of a new food comes from its name, a sent id does not count (F2). */
export const createFoodRequest = z.strictObject({ food: z.unknown() });
export const createFoodResponse = z.strictObject({
  id: slugSchema,
  version,
  tx: z.number().int().min(1),
});
export const deleteFoodResponse = z.strictObject({ tx: z.number().int().min(1) });
export const forgetLearnedRequest = z.strictObject({ text: z.string().min(1).max(200), version });

/** Only the name goes to the AI (F3). */
export const foodSuggestRequest = z.strictObject({ name: z.string().min(1).max(MAX_FOOD_NAME) });
const months = z.array(z.int().min(1).max(12)).max(12);
export const foodSuggestResponse = z.strictObject({
  suggestion: z
    .strictObject({
      aisle: z.enum(AISLES),
      diet: foodDietSchema,
      season: months,
      available: months,
    })
    .nullable(),
  ai: z.strictObject({
    used: z.boolean(),
    failed: z.enum(AI_FAILURES).optional(),
    costMicroUsd: z.int().min(0),
  }),
});

/** Name and aisle go to the AI for measures and groups (F16). */
export const foodExtrasRequest = z.strictObject({
  name: z.string().min(1).max(MAX_FOOD_NAME),
  aisle: z.enum(AISLES),
});
export const foodExtrasResponse = z.strictObject({
  suggestion: z
    .strictObject({
      measures: foodMeasuresSchema,
      allergens: z.array(allergenSchema).max(21),
    })
    .nullable(),
  ai: foodSuggestResponse.shape.ai,
});

/** Name and aisle (`foodExtrasRequest`) go to the AI for nutrients per 100 g (M17). */
export const foodNutrientsResponse = z.strictObject({
  suggestion: nutrientsSchema.nullable(),
  ai: foodSuggestResponse.shape.ai,
});

/** "Noch zuordnen" (F4): ingredients without a food, grouped by normalized name, at most 500. */
export const MAX_UNASSIGNED = 500;
const recipeRef = z.strictObject({ id: idSchema, version });
export const unassignedResponse = z.strictObject({
  items: z
    .array(
      z.strictObject({
        text: z.string(),
        recipes: z.int().min(1),
        ids: z.array(recipeRef),
      }),
    )
    .max(MAX_UNASSIGNED),
});
export const assignFoodRequest = z.strictObject({
  text: z.string().min(1).max(200),
  foodId: slugSchema,
  recipes: z.array(recipeRef).min(1).max(5000),
});
export const assignFoodResponse = z.strictObject({ tx: z.int().min(1) });
export type UnassignedItem = z.infer<typeof unassignedResponse>['items'][number];

/** "Zuordnung nachholen": what would get a food, and what did (P21). */
const count = z.int().min(0);
export const backfillRequest = z.strictObject({});
export const backfillCountsResponse = z.strictObject({
  recipes: count,
  ingredients: count,
  pantryItems: count,
  moved: count,
});
export const backfillResponse = backfillCountsResponse.extend({ tx: z.int().min(1).nullable() });
export type BackfillCounts = z.infer<typeof backfillCountsResponse>;

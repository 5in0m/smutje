// Answer format of the snapshot a device keeps for use without network (ARCHITECTURE.md §5, ADR-017, ADR-022).
import { z } from 'zod';
import { foodSchema, recipeSchema, settingsSchema } from '../model/schema.ts';

export const SNAPSHOT_FORMAT = 1;
export const MAX_FOODS = 2000;

export const recipeSnapshotResponse = z.strictObject({
  format: z.literal(SNAPSHOT_FORMAT),
  seq: z.int().min(0),
  settings: settingsSchema,
  recipes: z.array(z.strictObject({ recipe: recipeSchema, version: z.int().min(1) })).max(5000),
  invalid: z.int().min(0),
  foods: z.array(foodSchema).max(MAX_FOODS),
});
export type RecipeSnapshot = z.infer<typeof recipeSnapshotResponse>;

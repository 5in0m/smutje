// Request and answer formats of recipes, review, undo, changes and settings, shared by server and interface (ARCHITECTURE.md §5, ADR-003, ADR-010).
import { z } from 'zod';
import {
  idSchema,
  recipeBasisSchema,
  recipeSchema,
  recipeStatusSchema,
  settingsSchema,
  slugSchema,
} from '../model/schema.ts';

const version = z.number().int().min(1);
const seq = z.number().int().min(0);
const tx = z.number().int().min(1);

export const findingSchema = z.strictObject({
  level: z.enum(['error', 'warning']),
  path: z.string(),
  code: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});

export const recipeSummarySchema = z.strictObject({
  id: idSchema,
  title: z.string(),
  basis: recipeBasisSchema,
  tags: z.array(z.string()),
  totalMinutes: z.number().int().min(0).optional(),
  status: recipeStatusSchema,
  reviewNoteCount: z.number().int().min(0),
  version,
});

export const recipeListResponse = z.strictObject({
  recipes: z.array(recipeSummarySchema),
  invalid: z.number().int().min(0),
});
export const recipeResponse = z.strictObject({ recipe: recipeSchema, version });

export const MAX_CORRECTIONS = 2000;
/** Explicit corrections of the food matching, remembered as spellings (ADR-031); import and editor. */
export const correctionsSchema = z
  .array(z.strictObject({ text: z.string().min(1).max(200), foodId: slugSchema }))
  .max(MAX_CORRECTIONS);

/**
 * `recipe` is checked by the command, so that its findings name paths inside the recipe.
 * `corrections` is optional: an old app in the cache does not send it (F4).
 */
export const createRecipeRequest = z.strictObject({
  recipe: z.unknown(),
  status: recipeStatusSchema.optional(),
  corrections: correctionsSchema.optional(),
});
export const updateRecipeRequest = z.strictObject({
  recipe: z.unknown(),
  version,
  corrections: correctionsSchema.optional(),
});
/** `stepNotes` replaces all notes on steps (an empty list clears them); `kitchenNotes: null` clears the free text (N1, ADR-020). */
export const setNotesRequest = z.strictObject({
  version,
  stepNotes: z.array(z.strictObject({ step: z.int().min(0).max(99), text: z.string() })).max(100),
  kitchenNotes: z.string().nullable(),
});
export const approveRequest = z.strictObject({ version });
export const undoRequest = z.strictObject({ tx });

export const writeResponse = z.strictObject({
  id: idSchema.optional(),
  version: version.optional(),
  tx,
});
export const approveCleanResponse = z.strictObject({
  count: z.number().int().min(0),
  tx: tx.nullable(),
});
export const settingsResponse = z.strictObject({ settings: settingsSchema });

export const changeEntrySchema = z.strictObject({
  seq: z.number().int().min(1),
  tx,
  kind: z.string(),
  id: z.string(),
  command: z.string(),
  at: z.string(),
  by: z.string(),
});
export const changesResponse = z.strictObject({
  lastSeq: seq,
  changes: z.array(changeEntrySchema),
});

export const conflictResponse = z.strictObject({
  error: z.literal('conflict'),
  actualVersion: version.nullable(),
});
export const invalidResponse = z.strictObject({
  error: z.literal('invalid'),
  findings: z.array(findingSchema),
});

export type RecipeSummaryResponse = z.infer<typeof recipeSummarySchema>;
export type RecipeListResponse = z.infer<typeof recipeListResponse>;
export type RecipeResponse = z.infer<typeof recipeResponse>;
export type CreateRecipeRequest = z.infer<typeof createRecipeRequest>;
export type UpdateRecipeRequest = z.infer<typeof updateRecipeRequest>;
export type SetNotesRequest = z.infer<typeof setNotesRequest>;
export type WriteResponse = z.infer<typeof writeResponse>;
export type ApproveCleanResponse = z.infer<typeof approveCleanResponse>;
export type ChangesResponse = z.infer<typeof changesResponse>;
export type ConflictResponse = z.infer<typeof conflictResponse>;
export type InvalidResponse = z.infer<typeof invalidResponse>;

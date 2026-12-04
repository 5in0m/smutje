// Request and answer formats of the suggestions for one place in the plan, shared by server and interface (P9, ADR-018).
import { z } from 'zod';
import { idSchema, localDateSchema, slugSchema } from '../model/schema.ts';
import { REASON_CODES } from '../planner/types.ts';

export const MAX_SUGGESTIONS = 20;
const params = z.record(z.string().max(40), z.union([z.string().max(200), z.number()]));

/** Without `personIds` everyone eats; `entryId` is the entry being changed, it does not count as an earlier meal. */
export const suggestRequest = z.strictObject({
  date: localDateSchema,
  mealId: slugSchema,
  personIds: z.array(idSchema).max(20).optional(),
  persons: z.int().min(1).max(100).optional(),
  entryId: idSchema.optional(),
  mode: z.enum(['manual', 'auto']),
  offset: z.int().min(0).max(10_000).default(0),
  limit: z.int().min(1).max(MAX_SUGGESTIONS).default(5),
  seed: z.int().min(0).max(0xffffffff).optional(),
});

export const reasonSchema = z.strictObject({
  code: z.enum(REASON_CODES),
  points: z.int(),
  params,
});
export const blockSchema = z.strictObject({
  code: z.enum(['intolerance', 'diet', 'veto', 'unavailable', 'too-long', 'fixed-basis']),
  params,
});
export const suggestionSchema = z.strictObject({
  recipeId: idSchema,
  title: z.string().min(1).max(200),
  points: z.int(),
  reasons: z.array(reasonSchema).max(20),
  blocks: z.array(blockSchema).max(6),
});
/** `total` counts every suggestion, not only this page. */
export const suggestResponse = z.strictObject({
  suggestions: z.array(suggestionSchema).max(MAX_SUGGESTIONS),
  total: z.int().min(0),
});

export type SuggestRequest = z.input<typeof suggestRequest>;
export type Suggestion = z.infer<typeof suggestionSchema>;
export type SuggestResponse = z.infer<typeof suggestResponse>;

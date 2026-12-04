// Request and answer formats of the import with preview, shared by server and interface (ARCHITECTURE.md §9, ADR-031).
import { z } from 'zod';
import { AI_FAILURES } from './ai.ts';
import { correctionsSchema, findingSchema } from './recipes.ts';
import { idSchema, recipeDraftSchema, recipeStatusSchema, slugSchema } from '../model/schema.ts';

export const MAX_COMMIT_ITEMS = 5000;
export { MAX_CORRECTIONS } from './recipes.ts';
export const MAX_PHOTOS = 4;

const version = z.number().int().min(1);

export const previewRequest = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('link'), url: z.string().max(4000) }),
  z.strictObject({ kind: z.literal('text'), text: z.string().max(200_000) }),
]);

export const photosRequest = z.strictObject({
  images: z
    .array(
      z.strictObject({
        mime: z.enum(['image/jpeg', 'image/png']),
        // 5 MB as base64, a little more for padding
        base64: z.string().max(6_700_000),
      }),
    )
    .min(1)
    .max(MAX_PHOTOS),
});

/** `draft` is checked by the command, so that its findings name paths inside the draft. */
export const commitRequest = z.strictObject({
  items: z
    .array(
      z.strictObject({
        draft: z.unknown(),
        action: z.enum(['create', 'replace', 'skip']),
        existingId: idSchema.optional(),
        expectedVersion: version.optional(),
      }),
    )
    .max(MAX_COMMIT_ITEMS),
  corrections: correctionsSchema,
});
export type CommitRequest = z.infer<typeof commitRequest>;

const diffSchema = z.strictObject({
  field: z.enum(['title', 'basis', 'ingredients', 'steps', 'times', 'tags', 'notes']),
  before: z.string(),
  after: z.string(),
});

export const previewItemSchema = z.strictObject({
  draft: recipeDraftSchema,
  status: z.enum(['new', 'same', 'changed']),
  existing: z.strictObject({ id: idSchema, version, status: recipeStatusSchema }).optional(),
  diff: z.array(diffSchema),
  matches: z.array(
    z.strictObject({
      path: z.string(),
      name: z.string(),
      foodId: slugSchema.nullable(),
      via: z.enum(['source', 'learned', 'rule', 'ai']).nullable(),
    }),
  ),
});

export const previewResponse = z.strictObject({
  preview: z.strictObject({
    items: z.array(previewItemSchema).max(MAX_COMMIT_ITEMS),
    findings: z.array(findingSchema),
    ai: z.strictObject({
      used: z.boolean(),
      failed: z.enum(AI_FAILURES).optional(),
      costMicroUsd: z.int().min(0),
    }),
  }),
});

export const commitResponse = z.strictObject({
  created: z.int().min(0),
  replaced: z.int().min(0),
  skipped: z.int().min(0),
  tx: z.int().min(1).nullable(),
});

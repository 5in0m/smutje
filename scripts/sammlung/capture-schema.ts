// Format of a capture file written by a collection session for one section of a PDF (ADR-010).
import { z } from 'zod';
import { reviewNoteSchema } from '../../src/domain/model/schema.ts';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const minutes = z.number().int().min(0).max(10000);

export const captureRecipeSchema = z.strictObject({
  page: z.number().int().min(1).max(5000),
  title: text(1, 200),
  yieldText: text(1, 200).optional(),
  ingredients: z.array(z.string().max(500)).max(300),
  steps: z.array(text(1, 5000)).max(100),
  prepMinutes: minutes.optional(),
  cookMinutes: minutes.optional(),
  totalMinutes: minutes.optional(),
  tags: z.array(text(1, 40)).max(30),
  notes: text(1, 10000).optional(),
  reviewNotes: z.array(reviewNoteSchema).max(50),
});

export const captureFileSchema = z.strictObject({
  format: z.literal('smutje.capture'),
  version: z.literal(1),
  sourceFile: text(1, 300),
  pages: z.string().regex(/^\d+-\d+$/),
  recipes: z.array(captureRecipeSchema).max(500),
  skipped: z
    .array(z.strictObject({ page: z.number().int().min(1).max(5000), reason: text(1, 300) }))
    .max(500),
});

export type CaptureRecipe = z.infer<typeof captureRecipeSchema>;
export type CaptureFile = z.infer<typeof captureFileSchema>;

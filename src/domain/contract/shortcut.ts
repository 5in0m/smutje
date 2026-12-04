// Request and answer of the shortcut "Zu Smutje": exactly one of link, text or photos in, a message for the phone out (ADR-032).
import { z } from 'zod';
import { idSchema } from '../model/schema.ts';
import { MAX_PHOTOS } from './import.ts';

export const shortcutRecipeRequest = z
  .strictObject({
    url: z.string().min(1).max(2000).optional(),
    text: z.string().min(1).max(100_000).optional(),
    images: z
      .array(
        z.strictObject({
          mime: z.enum(['image/jpeg', 'image/png']),
          // 5 MB as base64, as in the import of photos
          base64: z.string().min(1).max(6_700_000),
        }),
      )
      .min(1)
      .max(MAX_PHOTOS)
      .optional(),
  })
  .refine((r) => [r.url, r.text, r.images].filter((v) => v !== undefined).length === 1, {
    error: 'exactly-one',
  });
export type ShortcutRecipeRequest = z.infer<typeof shortcutRecipeRequest>;

export const shortcutRecipeResponse = z.strictObject({
  status: z.enum(['saved', 'known', 'failed']),
  message: z.string(),
  title: z.string().nullable(),
  recipeId: idSchema.nullable(),
});
export type ShortcutRecipeResponse = z.infer<typeof shortcutRecipeResponse>;

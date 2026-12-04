// Request and answer formats of the photos at pantry items, shared by server and interface (ADR-038).
import { z } from 'zod';
import { MAX_PHOTO_BASE64 } from '../model/photo.ts';
import { pantryTextPreviewResponse } from './pantry.ts';

/** A body of `POST /api/photos`: one shrunk photo as base64. */
export const MAX_PHOTO_BODY_BYTES = 2_000_000;
export const createPhotoRequest = z.strictObject({
  base64: z.string().min(1).max(MAX_PHOTO_BASE64),
});
export const createPhotoResponse = z.strictObject({ id: z.uuid(), tx: z.int().min(1) });
/** „Was ist das?“ answers like the preview of the pantry text; on a refusal `items` is empty. */
export const photoSuggestResponse = pantryTextPreviewResponse;
export type PhotoSuggestResponse = z.infer<typeof photoSuggestResponse>;

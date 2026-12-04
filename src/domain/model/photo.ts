// A photo at a pantry item: shrunk on the device, without metadata, stored encrypted as its own document, never in a snapshot (ADR-038).
import { z } from 'zod';
import { idSchema } from './schema.ts';

/** Bytes of a photo after removing its metadata. */
export const MAX_PHOTO_BYTES = 1_000_000;
/** Longest side the device shrinks to; the server accepts nothing larger. */
export const MAX_PHOTO_SIDE = 1024;
/** Base64 of 1 MB is about 1.34 MB. */
export const MAX_PHOTO_BASE64 = 1_400_000;
/** Photos a device keeps without a connection, and photos one basket may carry. */
export const MAX_PENDING_PHOTOS = 10;

const side = z.int().min(1).max(MAX_PHOTO_SIDE);

// The device always sends JPEG; PNG is accepted because the server never re-encodes (ADR-030).
export const photoSchema = z.strictObject({
  id: idSchema,
  mime: z.enum(['image/jpeg', 'image/png']),
  base64: z.string().max(MAX_PHOTO_BASE64),
  width: side,
  height: side,
});
export type Photo = z.infer<typeof photoSchema>;

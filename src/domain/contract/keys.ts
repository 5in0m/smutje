// Request and answer formats of the API keys: list, create, revoke; the secret only in the answer of creating (ADR-032).
import { z } from 'zod';
import { calendarOptionsSchema } from '../calendar/options.ts';
import { idSchema } from '../model/schema.ts';

export const apiKeyView = z.strictObject({
  id: idSchema,
  name: z.string(),
  template: z.string(),
  hint: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
  /** Only in the list of an admin, who sees the keys of every account. */
  login: z.string().optional(),
  /** Only for `calendar-feed`: what the feed shows (T2). */
  options: calendarOptionsSchema.optional(),
});
export type ApiKeyView = z.infer<typeof apiKeyView>;

export const listKeysResponse = z.strictObject({ keys: z.array(apiKeyView) });

/** Loose on purpose: the use case checks name and template and answers with findings. */
export const createKeyRequest = z.strictObject({
  name: z.string(),
  template: z.string(),
  /** Only with `calendar-feed`, checked against `calendarOptionsSchema` by the use case (T2). */
  options: z.unknown().optional(),
});
export type CreateKeyRequest = z.infer<typeof createKeyRequest>;

export const createKeyResponse = z.strictObject({ key: apiKeyView, secret: z.string() });

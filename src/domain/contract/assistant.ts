// Request and answers of „Mit eigenem Chat planen“: the text for the chat and the pasted answer, shared by server and interface (Z4, ADR-037).
import { z } from 'zod';
import { CHAT_TEXT_MAX } from '../assistant/chat-text.ts';
import { idSchema, localDateSchema, slugSchema } from '../model/schema.ts';
import { dropCodeSchema, MAX_SLOTS } from './proposals.ts';

/** Body of the pasted answer: a little over 65 536 characters, which are checked in the text itself. */
export const PASTE_MAX_BYTES = 70_000;

export const chatContextRequest = z.strictObject({
  slots: z
    .array(z.strictObject({ date: localDateSchema, mealId: slugSchema }))
    .min(1)
    .max(MAX_SLOTS),
  personIds: z.array(idSchema).max(20).optional(),
});
export const chatContextResponse = z.strictObject({
  text: z.string().max(CHAT_TEXT_MAX),
  truncated: z.boolean(),
});

export const pasteProposalRequest = z.strictObject({ text: z.string().max(200_000) });
export const pasteProposalResponse = z.strictObject({
  id: idSchema,
  accepted: z.int().min(1),
  dropped: z.array(z.strictObject({ index: z.int().min(0), code: dropCodeSchema })).max(100),
});

/** The findings of a 422 on the pasted answer: one of these codes; `invalid` carries the paths in `path`. */
export const PASTE_FAILURES = [
  'too-large',
  'no-json',
  'bad-json',
  'invalid',
  'nothing-left',
  'too-many-proposals',
] as const;

export type ChatContextRequest = z.infer<typeof chatContextRequest>;
export type ChatContextResponse = z.infer<typeof chatContextResponse>;
export type PasteProposalRequest = z.infer<typeof pasteProposalRequest>;
export type PasteProposalResponse = z.infer<typeof pasteProposalResponse>;

// Request and answer formats of the cooking notes with AI: preview, apply the accepted changes, save as note (N2, ADR-020, ADR-029).
import { z } from 'zod';
import { MAX_NOTE_CHANGES, NOTE_TEXT_MAX, noteChangeSchema } from '../ai/note-tasks.ts';
import { recipeDraftSchema } from '../model/schema.ts';
import { AI_FAILURES } from './ai.ts';

const version = z.number().int().min(1);
const userText = z.string().trim().min(1).max(NOTE_TEXT_MAX);

export const cookNotesPreviewRequest = z.strictObject({ text: userText });
export const cookNotesApplyRequest = z.strictObject({
  version,
  changes: z.array(noteChangeSchema).min(1).max(MAX_NOTE_CHANGES),
});
export const cookNotesAppendRequest = z.strictObject({ version, text: userText });

/** `before` and `after` are the recipe without its id and status; `version` goes back with the accepted changes. */
export const cookNotesPreviewResponse = z.union([
  z.strictObject({
    ok: z.literal(true),
    version,
    changes: z.array(noteChangeSchema).max(MAX_NOTE_CHANGES),
    dropped: z.int().min(0).max(MAX_NOTE_CHANGES),
    before: recipeDraftSchema,
    after: recipeDraftSchema,
  }),
  z.strictObject({ ok: z.literal(false), reason: z.enum(AI_FAILURES) }),
]);
export type CookNotesPreview = z.infer<typeof cookNotesPreviewResponse>;

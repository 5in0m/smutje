// Requests and answers of the shortcut „Einkauf nach Erinnerungen“: the open lines out, checked keys in, a message for the phone back (T8, ADR-025, ADR-032).
import { z } from 'zod';
import { idSchema } from '../model/schema.ts';

/** At most this many lines go out and this many keys come in at once; a list has at most 500 lines. */
export const MAX_REMINDER_LINES = 500;

export const remindersListResponse = z.strictObject({
  listId: idSchema.nullable(),
  lines: z
    .array(z.strictObject({ key: z.string().min(1).max(120), title: z.string().min(1) }))
    .max(MAX_REMINDER_LINES),
});
export type RemindersListResponse = z.infer<typeof remindersListResponse>;

export const remindersCheckedRequest = z.strictObject({
  listId: idSchema,
  keys: z.array(z.string().min(1).max(120)).min(1).max(MAX_REMINDER_LINES),
});
export type RemindersCheckedRequest = z.infer<typeof remindersCheckedRequest>;

/** Counts only; which keys went where the shortcut does not need. */
export const remindersCheckedResponse = z.strictObject({
  accepted: z.int().min(0),
  already: z.int().min(0),
  unknown: z.int().min(0),
  conflict: z.int().min(0),
  message: z.string(),
});
export type RemindersCheckedResponse = z.infer<typeof remindersCheckedResponse>;

export const remindersOtherListResponse = z.strictObject({
  error: z.literal('other-list'),
  message: z.string(),
});

// Request and answer formats of the .ics import and of the page „Anbindungen“ (subscribed calendar), shared by server and interface (T5, T6, T7, P13, ADR-024, ADR-040, ADR-041).
import { z } from 'zod';
import { CALDAV_ERRORS, CONNECTION_ERRORS } from '../calendar/connection.ts';
import { FEED_ERRORS } from '../calendar/feed.ts';
import { ICS_LIMITS } from '../calendar/ical-read.ts';
import { calendarOptionsSchema } from '../calendar/options.ts';
import { CHANGE_KINDS } from '../calendar/sync.ts';
import { localDateSchema, slugSchema, timeSchema } from '../model/schema.ts';

export const MAX_IMPORT_PICKS = 500;
const SKIP_REASONS = ['no-title', 'no-start', 'cancelled', 'bad-date', 'line-too-long'] as const;

/** The file as text; its size in bytes is checked by the server (`too-large`). */
export const icsPreviewRequest = z.strictObject({ text: z.string().max(ICS_LIMITS.maxBytes) });
export const icsPreviewResponse = z.strictObject({
  events: z
    .array(
      z.strictObject({
        index: z.int().min(0),
        title: z.string().min(1).max(80),
        date: localDateSchema,
        endDate: localDateSchema.optional(),
        time: timeSchema.optional(),
        repeat: z.enum(['once', 'yearly', 'weekly']),
        typeId: slugSchema,
        duplicate: z.boolean(),
      }),
    )
    .max(ICS_LIMITS.maxEvents),
  skipped: z
    .array(z.strictObject({ reason: z.enum(SKIP_REASONS), title: z.string().max(80).optional() }))
    .max(ICS_LIMITS.maxEvents),
  simplified: z.int().min(0),
});
export const icsImportRequest = z.strictObject({
  text: z.string().max(ICS_LIMITS.maxBytes),
  picks: z
    .array(z.strictObject({ index: z.int().min(0).max(ICS_LIMITS.maxEvents), typeId: slugSchema }))
    .max(MAX_IMPORT_PICKS),
});
export const icsImportResponse = z.strictObject({ count: z.int().min(0), tx: z.int().min(0) });

export const feedViewSchema = z.strictObject({
  url: z.string().max(2000),
  lastFetchAt: z.iso.datetime().optional(),
  lastError: z.enum(FEED_ERRORS).optional(),
  count: z.int().min(0),
});
export const feedResponse = z.strictObject({ feed: feedViewSchema.nullable() });
export const setFeedRequest = z.strictObject({ url: z.string().max(2100).nullable() });

export type IcsPreviewResponse = z.infer<typeof icsPreviewResponse>;
export type FeedViewResponse = z.infer<typeof feedViewSchema>;

// Google Calendar and the waiting changes (T6, ADR-040): never secret or token in an answer.
export const googleViewSchema = z.strictObject({
  configured: z.boolean(),
  connected: z.boolean(),
  enabled: z.boolean(),
  options: calendarOptionsSchema,
  tasks: z.strictObject({ enabled: z.boolean(), granted: z.boolean() }),
  lastSyncAt: z.iso.datetime().optional(),
  lastError: z.enum(CONNECTION_ERRORS).optional(),
  clientIdHint: z.string().max(20).optional(),
  redirectUri: z.string().max(2100).optional(),
  pending: z.int().min(0),
});
export const googleResponse = z.strictObject({ google: googleViewSchema });
/** Start of the consent; `tasks` also asks for the right for Google Tasks (T9). */
export const googleStartRequest = z.strictObject({ tasks: z.boolean().optional() });
export const googleStartResponse = z.strictObject({ url: z.string().max(4000) });
const shapeView = z.strictObject({
  date: localDateSchema,
  time: timeSchema.optional(),
  minutes: z.int().min(1).optional(),
  summary: z.string().max(1100),
});
export const CHANGE_STATUSES = ['ok', 'read-only', 'changed-meanwhile', 'recipe-to-text'] as const;
export const calendarChangesResponse = z.strictObject({
  changes: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(100),
        kind: z.enum(CHANGE_KINDS),
        before: shapeView.optional(),
        after: shapeView.optional(),
        status: z.enum(CHANGE_STATUSES),
        seenAt: z.iso.datetime(),
      }),
    )
    .max(1000),
});
export const changeTxResponse = z.strictObject({ tx: z.int().min(0) });

export type GoogleViewResponse = z.infer<typeof googleViewSchema>;

// CalDAV (T7, ADR-041): never the password in an answer.
export const caldavViewSchema = z.strictObject({
  configured: z.boolean(),
  connected: z.boolean(),
  enabled: z.boolean(),
  options: calendarOptionsSchema,
  url: z.string().max(500).optional(),
  usernameHint: z.string().max(20).optional(),
  allowPrivateHost: z.boolean(),
  calendarName: z.string().max(200).optional(),
  lastSyncAt: z.iso.datetime().optional(),
  lastError: z.enum(CALDAV_ERRORS).optional(),
  pending: z.int().min(0),
});
export const CALDAV_CONNECT_ERRORS = [
  'auth',
  'private',
  'network',
  'not-found',
  'precondition',
  'bad-response',
  'bad-url',
] as const;
export const caldavResponse = z.strictObject({
  caldav: caldavViewSchema,
  calendars: z
    .array(z.strictObject({ href: z.string().max(1000), name: z.string().max(1000) }))
    .max(200)
    .optional(),
});
export const caldavErrorResponse = z.strictObject({ error: z.enum(CALDAV_CONNECT_ERRORS) });
export type CaldavViewResponse = z.infer<typeof caldavViewSchema>;
export type CaldavResponse = z.infer<typeof caldavResponse>;
export type CaldavCalendarChoice = NonNullable<z.infer<typeof caldavResponse>['calendars']>[number];
export type CalendarChangeView = z.infer<typeof calendarChangesResponse>['changes'][number];

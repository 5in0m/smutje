// Stored formats of a calendar connection (Google, T6; CalDAV, T7): access with tokens, records of what Smutje wrote, changes from outside that wait for a tap; pure (T6, T7, P13, ADR-007, ADR-040, ADR-041).
import { z } from 'zod';
import { localDateSchema, timeSchema } from '../model/schema.ts';
import { calendarOptionsSchema } from './options.ts';
import { CHANGE_KINDS, type EventShape, type ExternalChange, type SyncRecord } from './sync.ts';

export const GOOGLE_ID = 'google';
export const CONNECTION_IDS = ['google', 'caldav'] as const;
export type ConnectionId = (typeof CONNECTION_IDS)[number];
export const CONNECTION_ERRORS = [
  'reauth',
  'network',
  'quota',
  'calendar-gone',
  'too-many-changes',
] as const;
export type ConnectionError = (typeof CONNECTION_ERRORS)[number];
/** The only right Smutje asks Google for: calendars it created itself (P13). */
export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
/** The right for the shopping list in Google Tasks (T9, P13); asked only when the household wants it. */
export const GOOGLE_TASKS_SCOPE = 'https://www.googleapis.com/auth/tasks';

export const googleConnectionSchema = z.strictObject({
  id: z.literal(GOOGLE_ID),
  clientId: z.string().min(10).max(200),
  clientSecret: z.string().min(10).max(200),
  refreshToken: z.string().max(2000).optional(),
  accessToken: z.string().max(4000).optional(),
  accessExpiresAt: z.iso.datetime().optional(),
  scopes: z.array(z.string().max(200)).max(5).optional(),
  calendarId: z.string().max(300).optional(),
  /** The shopping list in Google Tasks (T9): the switch and the id of the list „Smutje Einkauf“. */
  tasks: z
    .strictObject({ enabled: z.boolean(), listId: z.string().max(300).optional() })
    .optional(),
  options: calendarOptionsSchema,
  enabled: z.boolean(),
  /** Account the scheduler writes with (as `feed.setBy`, T5). */
  setBy: z.string().min(1).max(100),
  lastSyncAt: z.iso.datetime().optional(),
  lastError: z.enum(CONNECTION_ERRORS).optional(),
});
export type GoogleConnection = z.infer<typeof googleConnectionSchema>;

// Typed as the sync's own types, so that both must agree (as `parsedEventSchema`, T5).
const shapeSchema: z.ZodType<EventShape> = z.strictObject({
  date: localDateSchema,
  time: timeSchema.optional(),
  minutes: z.int().min(1).max(100_000).optional(),
  summary: z.string().max(1100),
});
export const syncRecordSchema: z.ZodType<SyncRecord> = z.strictObject({
  key: z.string().min(1).max(200),
  remoteId: z.string().min(1).max(1100),
  etag: z.string().max(200),
  date: localDateSchema,
  time: timeSchema.optional(),
  minutes: z.int().min(1).max(100_000).optional(),
  summary: z.string().max(1100),
  hash: z.string().max(20),
});
export const MAX_SYNC_RECORDS = 5000;
export const MAX_SEEN_FOREIGN = 2000;
export const calendarSyncSchema = z.strictObject({
  records: z.array(syncRecordSchema).max(MAX_SYNC_RECORDS),
  seenForeign: z.array(z.string().max(1100)).max(MAX_SEEN_FOREIGN),
  syncToken: z.string().max(2000).optional(),
});
export type CalendarSync = z.infer<typeof calendarSyncSchema>;

export const externalChangeSchema: z.ZodType<ExternalChange> = z.strictObject({
  key: z.string().min(1).max(1200),
  kind: z.enum(CHANGE_KINDS),
  remoteId: z.string().min(1).max(1100),
  before: shapeSchema.optional(),
  after: shapeSchema.optional(),
});
export const calendarChangeSchema = z.strictObject({
  id: z.string().min(1).max(100),
  connection: z.enum(CONNECTION_IDS),
  change: externalChangeSchema,
  /** Version of the target in Smutje when the change was seen; null without one (`create`). */
  targetVersion: z.int().min(0).nullable(),
  seenAt: z.iso.datetime(),
});
export type CalendarChange = z.infer<typeof calendarChangeSchema>;

/** What the page shows of a connection; never secret or token. */
export interface GoogleConnectionView {
  configured: boolean;
  connected: boolean;
  enabled: boolean;
  options: z.infer<typeof calendarOptionsSchema>;
  /** Google Tasks (T9): the switch, and whether the access has the right for it. */
  tasks: { enabled: boolean; granted: boolean };
  lastSyncAt?: string;
  lastError?: ConnectionError;
  clientIdHint?: string;
  redirectUri?: string;
  pending: number;
}

/** True if the access of Google carries the right for Tasks. */
export const hasTasksScope = (conn: Pick<GoogleConnection, 'scopes'>): boolean =>
  conn.scopes?.includes(GOOGLE_TASKS_SCOPE) ?? false;

/** First 8 characters and „…“. */
export const clientIdHint = (clientId: string): string => `${clientId.slice(0, 8)}…`;

export const CALDAV_ID = 'caldav';
export const CALDAV_ERRORS = [
  'auth',
  'network',
  'calendar-gone',
  'bad-response',
  'too-many-changes',
] as const;
export type CaldavError = (typeof CALDAV_ERRORS)[number];

export const caldavConnectionSchema = z.strictObject({
  id: z.literal(CALDAV_ID),
  url: z.url().max(500),
  username: z.string().min(1).max(200),
  password: z.string().min(1).max(500),
  allowPrivateHost: z.boolean(),
  /** The calendar home found by `discover`, where „Smutje“ is created. */
  home: z.url().max(1000).optional(),
  calendarHref: z.string().max(1000).optional(),
  calendarName: z.string().max(200).optional(),
  options: calendarOptionsSchema,
  enabled: z.boolean(),
  /** Account the scheduler writes with (as at Google). */
  setBy: z.string().min(1).max(100),
  lastSyncAt: z.iso.datetime().optional(),
  lastError: z.enum(CALDAV_ERRORS).optional(),
});
export type CaldavConnection = z.infer<typeof caldavConnectionSchema>;

/** What the page shows of a CalDAV connection; never the password. */
export interface CaldavConnectionView {
  configured: boolean;
  connected: boolean;
  enabled: boolean;
  options: z.infer<typeof calendarOptionsSchema>;
  url?: string;
  usernameHint?: string;
  allowPrivateHost: boolean;
  calendarName?: string;
  lastSyncAt?: string;
  lastError?: CaldavError;
  pending: number;
}

/** The first 3 characters and „…“. */
export const usernameHint = (username: string): string =>
  `${Array.from(username).slice(0, 3).join('')}…`;

/** The address of Smutje's file for an event in a CalDAV calendar: `<calendar>/<key>.ics` (ADR-041). */
export function caldavEventUrl(calendar: string, key: string): string {
  const base = calendar.endsWith('/') ? calendar : `${calendar}/`;
  return new URL(`${encodeURIComponent(key)}.ics`, base).href;
}

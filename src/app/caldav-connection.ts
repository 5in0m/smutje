// Use cases of the CalDAV connection (only admin): address, name and password checked with `discover`, pick or create the calendar, options and switch, disconnect; the view never carries the password (T7, P13, ADR-007, ADR-040, ADR-041).
import { z } from 'zod';
import {
  CALDAV_ID,
  caldavConnectionSchema,
  usernameHint,
  type CaldavConnection,
  type CaldavConnectionView,
} from '../domain/calendar/connection.ts';
import { calendarOptionsSchema } from '../domain/calendar/options.ts';
import { calendarTexts } from '../domain/calendar/texts.ts';
import type {
  CaldavAccess,
  CaldavApi,
  CaldavCalendar,
  CaldavFailure,
  DocumentStore,
  WriteOp,
} from '../domain/ports.ts';
import { openChanges } from './calendar-changes.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { DEFAULT_GOOGLE_OPTIONS, forgetOps } from './google-connection.ts';

export const caldavConnectRequest = z.strictObject({
  url: z.string().trim().min(1).max(500),
  username: z.string().trim().min(1).max(200),
  /** Without one the stored password stays (the page never sees it). */
  password: z.string().min(1).max(500).optional(),
  allowPrivateHost: z.boolean(),
});
export const caldavCalendarRequest = z.union([
  z.strictObject({ href: z.string().min(1).max(1000) }),
  z.strictObject({ create: z.literal(true) }),
]);
export const caldavSettingsRequest = z.strictObject({
  options: calendarOptionsSchema.optional(),
  enabled: z.boolean().optional(),
});

/** Why connecting failed: the adapter's reasons, or an address that is no https address. */
export type CaldavConnectFailure = CaldavFailure | 'bad-url';
export type CaldavConnectResult =
  | { ok: true; value: { tx: number; calendars: CaldavCalendar[] } }
  | { ok: false; reason: 'connect'; error: CaldavConnectFailure }
  | { ok: false; reason: 'invalid' | 'conflict' | 'not-found' };

export function getCaldav(
  store: DocumentStore,
): { conn: CaldavConnection; version: number } | undefined {
  const doc = store.get('connection', CALDAV_ID);
  if (doc === undefined) return undefined;
  const parsed = caldavConnectionSchema.safeParse(doc.data);
  return parsed.success ? { conn: parsed.data, version: doc.version } : undefined;
}

export const accessOf = (conn: CaldavConnection): CaldavAccess => ({
  url: conn.url,
  username: conn.username,
  password: conn.password,
  allowPrivateHost: conn.allowPrivateHost,
});

export function caldavView(store: DocumentStore): CaldavConnectionView {
  const found = getCaldav(store)?.conn;
  const view: CaldavConnectionView = {
    configured: found !== undefined,
    connected: found?.calendarHref !== undefined,
    enabled: found?.enabled ?? false,
    options: found?.options ?? DEFAULT_GOOGLE_OPTIONS,
    allowPrivateHost: found?.allowPrivateHost ?? false,
    pending: openChanges(store, 'caldav').length,
  };
  if (found === undefined) return view;
  view.url = found.url;
  view.usernameHint = usernameHint(found.username);
  if (found.calendarName !== undefined) view.calendarName = found.calendarName;
  if (found.lastSyncAt !== undefined) view.lastSyncAt = found.lastSyncAt;
  if (found.lastError !== undefined) view.lastError = found.lastError;
  return view;
}

/** https, or http only together with the home network switch; never credentials in the address. */
function checkedUrl(
  url: string,
  allowPrivateHost: boolean,
): { url: string } | { error: CaldavConnectFailure } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { error: 'bad-url' };
  }
  if (parsed.username !== '' || parsed.password !== '') return { error: 'bad-url' };
  if (parsed.protocol === 'https:') return { url: parsed.href };
  if (parsed.protocol === 'http:')
    return allowPrivateHost ? { url: parsed.href } : { error: 'private' };
  return { error: 'bad-url' };
}

const put = (conn: CaldavConnection, version: number | null): WriteOp => ({
  type: 'put',
  kind: 'connection',
  id: CALDAV_ID,
  expectedVersion: version,
  data: conn,
});

function write(
  store: DocumentStore,
  ctx: CommandContext,
  command: string,
  ops: WriteOp[],
): CommandResult<{ tx: number }> {
  const result = store.write({ command, by: ctx.by, at: ctx.now }, ops);
  return result.ok ? { ok: true, value: { tx: result.tx } } : conflictOf(result);
}

/** Without calendar, state and error: what stays after another server or account. */
function withoutCalendar(conn: CaldavConnection): CaldavConnection {
  const rest = { ...conn };
  delete rest.calendarHref;
  delete rest.calendarName;
  delete rest.lastSyncAt;
  delete rest.lastError;
  return { ...rest, enabled: false };
}

/**
 * Command `connection.set` (admin, not undoable): checks address, name and password with
 * `discover` and stores them; another server or name forgets calendar, records and waiting changes.
 */
export async function connectCaldav(
  store: DocumentStore,
  ctx: CommandContext,
  api: CaldavApi,
  input: z.infer<typeof caldavConnectRequest>,
): Promise<CaldavConnectResult> {
  const checked = checkedUrl(input.url, input.allowPrivateHost);
  if ('error' in checked) return { ok: false, reason: 'connect', error: checked.error };
  const { url } = checked;
  const before = getCaldav(store);
  const password = input.password ?? before?.conn.password;
  if (password === undefined) return { ok: false, reason: 'invalid' };
  const access = {
    url,
    username: input.username,
    password,
    allowPrivateHost: input.allowPrivateHost,
  };
  const found = await api.discover(access);
  if (!found.ok) return { ok: false, reason: 'connect', error: found.reason };
  const current = getCaldav(store) ?? before;
  const same =
    current !== undefined &&
    current.conn.url === url &&
    current.conn.username === input.username &&
    current.conn.home === found.value.home;
  const base: CaldavConnection =
    current === undefined
      ? {
          id: CALDAV_ID,
          url,
          username: input.username,
          password,
          allowPrivateHost: input.allowPrivateHost,
          options: DEFAULT_GOOGLE_OPTIONS,
          enabled: false,
          setBy: ctx.by,
        }
      : same
        ? current.conn
        : withoutCalendar(current.conn);
  const next: CaldavConnection = {
    ...base,
    url,
    username: input.username,
    password,
    allowPrivateHost: input.allowPrivateHost,
    home: found.value.home,
    setBy: ctx.by,
  };
  // A new password ends an `auth` error.
  if (next.lastError === 'auth') delete next.lastError;
  const ops = [put(next, current?.version ?? null), ...(same ? [] : forgetOps(store, 'caldav'))];
  const result = write(store, ctx, 'connection.set', ops);
  if (!result.ok)
    return { ok: false, reason: result.reason === 'invalid' ? 'invalid' : 'conflict' };
  return { ok: true, value: { tx: result.value.tx, calendars: found.value.calendars } };
}

/**
 * Command `connection.set` (admin): the calendar Smutje writes to, a found one below the calendar
 * home or a new „Smutje“; another calendar forgets records and waiting changes; the sync goes on.
 */
export async function pickCaldavCalendar(
  store: DocumentStore,
  ctx: CommandContext,
  api: CaldavApi,
  input: z.infer<typeof caldavCalendarRequest>,
): Promise<CaldavConnectResult> {
  const current = getCaldav(store);
  const home = current?.conn.home;
  if (current === undefined || home === undefined) return { ok: false, reason: 'not-found' };
  let calendar: CaldavCalendar;
  if ('create' in input) {
    const made = await api.createCalendar(accessOf(current.conn), home, calendarTexts.calendarName);
    if (!made.ok) return { ok: false, reason: 'connect', error: made.reason };
    calendar = made.value;
  } else {
    // Only a calendar of this account: below its calendar home.
    if (!input.href.startsWith(home) || input.href === home)
      return { ok: false, reason: 'invalid' };
    const found = await api.discover(accessOf(current.conn));
    if (!found.ok) return { ok: false, reason: 'connect', error: found.reason };
    const match = found.value.calendars.find((c) => c.href === input.href);
    if (match === undefined) return { ok: false, reason: 'invalid' };
    calendar = match;
  }
  const latest = getCaldav(store) ?? current;
  const changed = latest.conn.calendarHref !== calendar.href;
  const next: CaldavConnection = {
    ...(changed ? withoutCalendar(latest.conn) : latest.conn),
    calendarHref: calendar.href,
    calendarName: calendar.name,
    enabled: true,
    setBy: ctx.by,
  };
  const ops = [put(next, latest.version), ...(changed ? forgetOps(store, 'caldav') : [])];
  const result = write(store, ctx, 'connection.set', ops);
  if (!result.ok)
    return { ok: false, reason: result.reason === 'invalid' ? 'invalid' : 'conflict' };
  return { ok: true, value: { tx: result.value.tx, calendars: [] } };
}

/** Command `connection.set` (admin): options and the switch „Abgleich an“. */
export function setCaldavSettings(
  store: DocumentStore,
  ctx: CommandContext,
  input: z.infer<typeof caldavSettingsRequest>,
): CommandResult<{ tx: number }> {
  const current = getCaldav(store);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  const next: CaldavConnection = {
    ...current.conn,
    ...(input.options === undefined ? {} : { options: input.options }),
    ...(input.enabled === undefined ? {} : { enabled: input.enabled }),
    setBy: ctx.by,
  };
  return write(store, ctx, 'connection.set', [put(next, current.version)]);
}

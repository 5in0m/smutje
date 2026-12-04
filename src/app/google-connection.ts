// Use cases of the Google connection (only admin): client id and secret, options, switch, tokens after the consent, disconnect with revoke; the view never carries secret or token (T6, P13, ADR-007, ADR-029, ADR-040).
import { z } from 'zod';
import {
  clientIdHint,
  googleConnectionSchema,
  GOOGLE_ID,
  hasTasksScope,
  type GoogleConnection,
  type GoogleConnectionView,
} from '../domain/calendar/connection.ts';
import { calendarOptionsSchema, type CalendarOptions } from '../domain/calendar/options.ts';
import type { DocumentStore, GoogleApi, GoogleTokens, WriteOp } from '../domain/ports.ts';
import { openChanges } from './calendar-changes.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';

/** What a new connection shows outside until the household chooses (as the default of the feed key). */
export const DEFAULT_GOOGLE_OPTIONS: CalendarOptions = {
  categories: ['meals', 'shopping', 'occasions'],
  details: 'title',
  cookAlarm: false,
};

export const googleClientRequest = z.strictObject({
  clientId: z.string().trim().min(10).max(200),
  clientSecret: z.string().trim().min(10).max(200).optional(),
});
export const googleSettingsRequest = z.strictObject({
  options: calendarOptionsSchema.optional(),
  enabled: z.boolean().optional(),
  /** The switch „Einkaufsliste nach Google Tasks“ (T9); needs the right for Tasks. */
  tasksEnabled: z.boolean().optional(),
});

export function getGoogle(
  store: DocumentStore,
): { conn: GoogleConnection; version: number } | undefined {
  const doc = store.get('connection', GOOGLE_ID);
  if (doc === undefined) return undefined;
  const parsed = googleConnectionSchema.safeParse(doc.data);
  return parsed.success ? { conn: parsed.data, version: doc.version } : undefined;
}

/** The view for the page; `redirectUri` only with an https public address. */
export function googleView(
  store: DocumentStore,
  redirectUri: string | undefined,
): GoogleConnectionView {
  const found = getGoogle(store)?.conn;
  const view: GoogleConnectionView = {
    configured: found !== undefined,
    connected: found?.refreshToken !== undefined,
    enabled: found?.enabled ?? false,
    options: found?.options ?? DEFAULT_GOOGLE_OPTIONS,
    tasks: {
      enabled: found?.tasks?.enabled ?? false,
      granted: found === undefined ? false : hasTasksScope(found),
    },
    pending: openChanges(store, 'google').length,
  };
  if (found?.lastSyncAt !== undefined) view.lastSyncAt = found.lastSyncAt;
  if (found?.lastError !== undefined) view.lastError = found.lastError;
  if (found !== undefined) view.clientIdHint = clientIdHint(found.clientId);
  if (redirectUri !== undefined) view.redirectUri = redirectUri;
  return view;
}

function putConnection(conn: GoogleConnection, version: number | null): WriteOp {
  return { type: 'put', kind: 'connection', id: GOOGLE_ID, expectedVersion: version, data: conn };
}

function writeConnection(
  store: DocumentStore,
  meta: { command: string; by: string; at: string },
  ops: WriteOp[],
): CommandResult<{ tx: number }> {
  const result = store.write(meta, ops);
  return result.ok ? { ok: true, value: { tx: result.tx } } : conflictOf(result);
}

/** Without tokens, calendar, sync state and error: what stays after a disconnect or a new client. */
function withoutAccess(conn: GoogleConnection): GoogleConnection {
  const rest = { ...conn };
  delete rest.refreshToken;
  delete rest.accessToken;
  delete rest.accessExpiresAt;
  delete rest.scopes;
  delete rest.lastError;
  delete rest.lastSyncAt;
  // The list at Google stays and is found again; only the switch goes off (T9).
  if (rest.tasks !== undefined) rest.tasks = { ...rest.tasks, enabled: false };
  return { ...rest, enabled: false };
}

/**
 * Command `connection.set` (admin, not undoable): client id and secret. Without a secret the stored
 * one stays (the page never sees it); a new client id ends the access.
 */
export function setGoogleClient(
  store: DocumentStore,
  ctx: CommandContext,
  input: z.infer<typeof googleClientRequest>,
): CommandResult<{ tx: number }> {
  const current = getGoogle(store);
  const secret = input.clientSecret ?? current?.conn.clientSecret;
  if (secret === undefined) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'clientSecret', code: 'required' }],
    };
  }
  const base: GoogleConnection =
    current === undefined
      ? {
          id: GOOGLE_ID,
          clientId: input.clientId,
          clientSecret: secret,
          options: DEFAULT_GOOGLE_OPTIONS,
          enabled: false,
          setBy: ctx.by,
        }
      : current.conn.clientId === input.clientId
        ? { ...current.conn, clientSecret: secret, setBy: ctx.by }
        : {
            ...withoutAccess(current.conn),
            clientId: input.clientId,
            clientSecret: secret,
            setBy: ctx.by,
          };
  return writeConnection(store, { command: 'connection.set', by: ctx.by, at: ctx.now }, [
    putConnection(base, current?.version ?? null),
  ]);
}

/** Command `connection.set` (admin): options and the switch „Abgleich an“. */
export function setGoogleSettings(
  store: DocumentStore,
  ctx: CommandContext,
  input: z.infer<typeof googleSettingsRequest>,
): CommandResult<{ tx: number }> {
  const current = getGoogle(store);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  if (input.tasksEnabled === true && !hasTasksScope(current.conn)) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'tasksEnabled', code: 'needs-scope' }],
    };
  }
  const next: GoogleConnection = {
    ...current.conn,
    ...(input.options === undefined ? {} : { options: input.options }),
    ...(input.enabled === undefined ? {} : { enabled: input.enabled }),
    ...(input.tasksEnabled === undefined
      ? {}
      : { tasks: { ...current.conn.tasks, enabled: input.tasksEnabled } }),
    setBy: ctx.by,
  };
  return writeConnection(store, { command: 'connection.set', by: ctx.by, at: ctx.now }, [
    putConnection(next, current.version),
  ]);
}

/** Command `connection.set` after the consent: tokens in, error out, sync on. */
export function storeGoogleTokens(
  store: DocumentStore,
  ctx: CommandContext,
  tokens: GoogleTokens,
): CommandResult<{ tx: number }> {
  const current = getGoogle(store);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  const next: GoogleConnection = { ...current.conn, enabled: true, setBy: ctx.by };
  delete next.lastError;
  next.accessToken = tokens.accessToken;
  next.accessExpiresAt = tokens.expiresAt;
  // Google sends a refresh token only with the first consent; `prompt=consent` asks for it each time.
  if (tokens.refreshToken !== undefined) next.refreshToken = tokens.refreshToken;
  if (tokens.scopes !== undefined) next.scopes = tokens.scopes;
  return writeConnection(store, { command: 'connection.set', by: ctx.by, at: ctx.now }, [
    putConnection(next, current.version),
  ]);
}

/** Deletes records, sync state and waiting changes of the connection; no network. */
export function forgetOps(store: DocumentStore, connection: 'google' | 'caldav'): WriteOp[] {
  const ops: WriteOp[] = [];
  const sync = store.get('calendar-sync', connection);
  if (sync !== undefined)
    ops.push({
      type: 'delete',
      kind: 'calendar-sync',
      id: connection,
      expectedVersion: sync.version,
    });
  for (const { change, version } of openChanges(store, connection)) {
    ops.push({ type: 'delete', kind: 'calendar-change', id: change.id, expectedVersion: version });
  }
  return ops;
}

/**
 * Command `connection.disconnect` (admin, not undoable): revoke at Google, then delete tokens,
 * records and waiting changes, even if the revoke fails. Client and calendar id stay, so a new
 * connection finds its calendar again; the calendar at Google stays.
 */
export async function disconnectGoogle(
  store: DocumentStore,
  ctx: CommandContext,
  api: GoogleApi,
): Promise<CommandResult<{ tx: number; revoked: boolean }>> {
  const before = getGoogle(store);
  if (before === undefined) return { ok: false, reason: 'not-found' };
  const token = before.conn.refreshToken ?? before.conn.accessToken;
  const revoked = token === undefined ? true : await api.revoke(token);
  const current = getGoogle(store) ?? before;
  const result = writeConnection(
    store,
    { command: 'connection.disconnect', by: ctx.by, at: ctx.now },
    [putConnection(withoutAccess(current.conn), current.version), ...forgetOps(store, 'google')],
  );
  return result.ok ? { ok: true, value: { tx: result.value.tx, revoked } } : result;
}

/** The reset way without network (CLI): connection, records and waiting changes go. */
export function forgetConnection(
  store: DocumentStore,
  ctx: CommandContext,
  connection: 'google' | 'caldav',
): CommandResult<{ tx: number; found: boolean }> {
  const doc = store.get('connection', connection);
  const ops: WriteOp[] = [
    ...(doc === undefined
      ? []
      : [
          {
            type: 'delete' as const,
            kind: 'connection' as const,
            id: connection,
            expectedVersion: doc.version,
          },
        ]),
    ...forgetOps(store, connection),
  ];
  if (ops.length === 0) return { ok: true, value: { tx: store.lastSeq(), found: false } };
  const result = writeConnection(
    store,
    { command: 'connection.disconnect', by: ctx.by, at: ctx.now },
    ops,
  );
  return result.ok
    ? { ok: true, value: { tx: result.value.tx, found: doc !== undefined } }
    : result;
}

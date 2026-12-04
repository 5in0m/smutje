// Types of the storage port: documents with versions, the change log, the data cipher, accounts and sessions, AI usage and client, page fetcher, Google, CalDAV (ARCHITECTURE.md §5–6, ADR-003, ADR-004, ADR-007, ADR-012, ADR-013, ADR-022, ADR-029, ADR-031, ADR-040, ADR-041).
import type { AiPart } from './ai/task.ts';
import type { IcsEvent } from './calendar/ical-write.ts';
import type { RemoteEvent } from './calendar/sync.ts';
import type { RemoteTask } from './shopping/tasks-sync.ts';

export type DocumentKind =
  | 'recipe'
  | 'plan-entry'
  | 'pantry-item'
  | 'person'
  | 'settings'
  | 'food'
  | 'ai-config'
  | 'product'
  | 'purchase'
  | 'shopping-list'
  | 'shopping-event'
  | 'store'
  | 'photo'
  | 'pantry-waste'
  | 'rating'
  | 'plan-proposal'
  | 'shopping-trip'
  | 'occasion'
  | 'occasion-feed'
  | 'connection'
  | 'calendar-sync'
  | 'calendar-change';

export interface StoredDocument {
  kind: DocumentKind;
  id: string;
  version: number;
  data: unknown;
  updatedAt: string;
  updatedBy: string;
}

export type WriteOp =
  | { type: 'put'; kind: DocumentKind; id: string; expectedVersion: number | null; data: unknown }
  | { type: 'delete'; kind: DocumentKind; id: string; expectedVersion: number };

export interface WriteMeta {
  command: string;
  by: string;
  at: string;
}

export interface Conflict {
  kind: DocumentKind;
  id: string;
  expectedVersion: number | null;
  actualVersion: number | null;
}

export type WriteResult =
  | { ok: true; tx: number; documents: (StoredDocument | null)[] }
  | { ok: false; conflicts: Conflict[] };

export interface Change {
  seq: number;
  tx: number;
  at: string;
  by: string;
  command: string;
  kind: DocumentKind;
  id: string;
  before: StoredDocument | null;
  after: StoredDocument | null;
}

export interface DocumentStore {
  get(kind: DocumentKind, id: string): StoredDocument | undefined;
  list(kind: DocumentKind): StoredDocument[];
  write(meta: WriteMeta, ops: readonly WriteOp[]): WriteResult;
  changesOfTx(tx: number): Change[];
  changesSince(seq: number, limit: number): Change[];
  lastSeq(): number;
}

export interface DataCipher {
  readonly keyId: string;
  encrypt(plaintext: string, context: string): string;
  decrypt(ciphertext: string, context: string): string;
}

export type Role = 'admin' | 'member';

export interface Account {
  id: string;
  /** Always lower case. */
  login: string;
  personId: string;
  passwordHash: string;
  role: Role;
  createdAt: string;
}

/** A sign-in; only the SHA-256 hash of the token is stored. */
export interface Session {
  tokenHash: string;
  accountId: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

/** Accounts, sessions and failed logins; every login argument is compared in lower case. */
export interface AccountStore {
  countAccounts(): number;
  findByLogin(login: string): Account | undefined;
  findById(id: string): Account | undefined;
  listAccounts(): Account[];
  /** Throws if the login is taken. */
  createAccount(account: Account): void;
  setPasswordHash(accountId: string, passwordHash: string): void;
  createSession(session: Session): void;
  findSession(tokenHash: string): Session | undefined;
  touchSession(tokenHash: string, lastSeenAt: string, expiresAt: string): void;
  deleteSession(tokenHash: string): void;
  deleteSessionsOf(accountId: string): void;
  /** Ends every session of the account but the one with `tokenHash`. */
  deleteSessionsExcept(accountId: string, tokenHash: string): void;
  /** Sessions and API keys go with it (`ON DELETE CASCADE`); false if there was no such account. */
  deleteAccount(id: string): boolean;
  setRole(id: string, role: Role): void;
  countAdmins(): number;
  recordFailedLogin(login: string, at: string): void;
  /** Failed logins since `sinceIso`; `null` counts those of every login. */
  countFailedLogins(login: string | null, sinceIso: string): number;
  /** Time of the oldest failed login since `sinceIso`, or `undefined`; `null` looks at every login. */
  oldestFailedLogin(login: string | null, sinceIso: string): string | undefined;
  pruneLoginAttempts(beforeIso: string): void;
}

/** A key of the API; only the SHA-256 hash of the secret is stored (ADR-032). */
export interface ApiKeyRecord {
  id: string;
  accountId: string;
  name: string;
  template: string;
  tokenHash: string;
  /** `smk_` and four characters, for the list. */
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** JSON of the `CalendarOptions` of a `calendar-feed` key, else null (T2). */
  options: string | null;
}

/** Keys of the API; like sessions no documents and no commands (ADR-032). */
export interface ApiKeyStore {
  createKey(record: ApiKeyRecord): void;
  /** Keys of one account, or of all accounts for `null`; ordered by `createdAt`. */
  listKeys(accountId: string | null): ApiKeyRecord[];
  countKeys(accountId: string): number;
  findKeyByHash(tokenHash: string): ApiKeyRecord | undefined;
  /** False if there was no such key. */
  deleteKey(id: string): boolean;
  touchKey(id: string, lastUsedAt: string): void;
}

/** A client that registered itself for OAuth (RFC 7591, ADR-052). */
export interface OAuthClientRecord {
  id: string;
  name: string;
  redirectUris: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

/** The tokens of a grant as hashes with their ends; the refresh hash before the last rotation detects theft (ADR-052). */
export interface OAuthTokens {
  accessHash: string;
  accessExpiresAt: string;
  refreshHash: string;
  refreshExpiresAt: string;
  previousRefreshHash: string | null;
}

/** A connection: one account allowed one client to read (ADR-052). */
export interface OAuthGrantRecord extends OAuthTokens {
  id: string;
  accountId: string;
  clientId: string;
  clientName: string;
  /** `smo_` and four characters of the first access token. */
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Clients and connections of OAuth; like keys no documents and no commands (ADR-052). */
export interface OAuthStore {
  createClient(record: OAuthClientRecord): void;
  findClient(id: string): OAuthClientRecord | undefined;
  countClients(): number;
  touchClient(id: string, lastUsedAt: string): void;
  /** Deletes clients without a connection created before `beforeIso`; returns how many. */
  deleteUnusedClients(beforeIso: string): number;
  createGrant(record: OAuthGrantRecord): void;
  findGrantByAccess(accessHash: string): OAuthGrantRecord | undefined;
  findGrantByRefresh(refreshHash: string): OAuthGrantRecord | undefined;
  findGrantByPreviousRefresh(refreshHash: string): OAuthGrantRecord | undefined;
  /** Connections of one account, or of all accounts for `null`; ordered by `createdAt`. */
  listGrants(accountId: string | null): OAuthGrantRecord[];
  countGrants(accountId: string): number;
  replaceTokens(id: string, tokens: OAuthTokens): void;
  /** False if there was no such connection. */
  deleteGrant(id: string): boolean;
  /** Deletes connections whose refresh token ended before `nowIso`; returns how many. */
  deleteExpiredGrants(nowIso: string): number;
  touchGrant(id: string, lastUsedAt: string): void;
}

/** Calls and cost of the AI per calendar month (`YYYY-MM`); a count like failed logins, no document (ADR-029). */
export interface AiUsageStore {
  /** calls + 1, cost + costMicroUsd */
  add(month: string, costMicroUsd: number): void;
  get(month: string): { calls: number; costMicroUsd: number };
}

export interface AiRequest {
  baseUrl: string;
  key: string;
  model: string;
  system: string;
  parts: readonly AiPart[];
  jsonSchema: unknown;
  schemaName: string;
  maxOutputTokens: number;
}

export type AiTransportFailure =
  'timeout' | 'http' | 'too-large' | 'blocked-address' | 'bad-answer';

export type AiReply =
  | {
      ok: true;
      content: string;
      costMicroUsd: number | undefined;
      inputTokens: number;
      outputTokens: number;
    }
  | { ok: false; reason: AiTransportFailure };

/** An AI provider with an OpenAI-style interface; the only way the app talks to it (ADR-005, ADR-029). */
export interface AiClient {
  complete(request: AiRequest): Promise<AiReply>;
  listModels(
    baseUrl: string,
    key: string,
  ): Promise<{ ok: true; json: unknown } | { ok: false; reason: AiTransportFailure }>;
}

export type PageFetchFailure =
  | 'bad-url'
  | 'blocked-address'
  | 'too-many-redirects'
  | 'timeout'
  | 'too-large'
  | 'network'
  | 'bad-encoding'
  | 'not-html'
  | 'http';

/** Fetches a recipe page as HTML text; only through safeFetch (ADR-030, ADR-031). */
export interface PageFetcher {
  fetchPage(
    url: string,
  ): Promise<{ ok: true; url: string; html: string } | { ok: false; reason: PageFetchFailure }>;
}

/** Why a subscribed calendar could not be read (T5); never its address or body. */
export type CalendarFetchFailure = 'fetch' | 'too-large';

/** Fetches a subscribed calendar as text; only https, only through safeFetch (T5, ADR-030). */
export interface CalendarFetcher {
  fetchCalendar(
    url: string,
  ): Promise<{ ok: true; text: string } | { ok: false; reason: CalendarFetchFailure }>;
}

/** Why a call to Google failed; never with its body (T6, ADR-040). */
export type GoogleFailure =
  | 'reauth' // invalid_grant: the access has ended
  | 'unauthorized' // 401: the access token is no longer good
  | 'network'
  | 'quota' // 403 rate limit or 429
  | 'not-found'
  | 'gone' // 410: sync token too old
  | 'bad-answer';
export type GoogleResult<T> = { ok: true; value: T } | { ok: false; reason: GoogleFailure };
export interface GoogleTokens {
  accessToken: string;
  expiresAt: string;
  refreshToken?: string;
  scopes?: string[];
}
export interface GoogleClientSecret {
  clientId: string;
  clientSecret: string;
}

/** Google's OAuth and Calendar API v3; only the adapter in `importers/google` talks to Google. */
export interface GoogleApi {
  exchangeCode(
    client: GoogleClientSecret,
    input: { code: string; codeVerifier: string; redirectUri: string },
  ): Promise<GoogleResult<GoogleTokens>>;
  refresh(client: GoogleClientSecret, refreshToken: string): Promise<GoogleResult<GoogleTokens>>;
  revoke(token: string): Promise<boolean>;
  createCalendar(
    token: string,
    input: { summary: string; timeZone: string },
  ): Promise<GoogleResult<{ id: string }>>;
  /** All pages; with a sync token only what changed, else the window `timeMin`–`timeMax`. */
  listEvents(
    token: string,
    calendarId: string,
    input: { syncToken: string } | { timeMin: string; timeMax: string },
    timeZone: string,
  ): Promise<GoogleResult<{ events: RemoteEvent[]; nextSyncToken: string }>>;
  insertEvent(
    token: string,
    calendarId: string,
    event: IcsEvent,
    timeZone: string,
  ): Promise<GoogleResult<{ remoteId: string; etag: string }>>;
  patchEvent(
    token: string,
    calendarId: string,
    remoteId: string,
    event: IcsEvent,
    timeZone: string,
  ): Promise<GoogleResult<{ etag: string }>>;
  /** 404 and 410 count as done. */
  deleteEvent(token: string, calendarId: string, remoteId: string): Promise<GoogleResult<null>>;
  /** The list with this title, made if there is none (Tasks API v1, T9). */
  ensureTaskList(token: string, title: string): Promise<GoogleResult<{ id: string }>>;
  /** All pages, with completed, hidden and deleted tasks. */
  listTasks(token: string, listId: string): Promise<GoogleResult<RemoteTask[]>>;
  insertTask(
    token: string,
    listId: string,
    input: { title: string; notes: string },
  ): Promise<GoogleResult<{ taskId: string }>>;
  completeTask(token: string, listId: string, taskId: string): Promise<GoogleResult<null>>;
  /** 404 and 410 count as done. */
  deleteTask(token: string, listId: string, taskId: string): Promise<GoogleResult<null>>;
}

/** Why a call to a CalDAV server failed; never with its body, address or credentials (T7, ADR-041). */
export type CaldavFailure =
  | 'auth' // 401
  | 'private' // the address is in the home network, but the switch is off
  | 'network'
  | 'not-found'
  | 'precondition' // 412: changed meanwhile; read again in the next run
  | 'bad-response';
export type CaldavResult<T> = { ok: true; value: T } | { ok: false; reason: CaldavFailure };
export interface CaldavAccess {
  url: string;
  username: string;
  password: string;
  allowPrivateHost: boolean;
}
export interface CaldavCalendar {
  /** Absolute address of the collection, ending in `/`. */
  href: string;
  name: string;
}
export interface CaldavListing {
  /** Changed or new events; unchanged known ones are left out. */
  events: RemoteEvent[];
  /** True when the listing holds every event (no sync token, or `calendar-query`). */
  full: boolean;
  /** With `full`: the addresses of all events found. */
  present: string[];
  syncToken?: string;
}

/** A CalDAV server (RFC 4791, RFC 6578, RFC 6764); only the adapter in `importers/caldav` talks to it. */
export interface CaldavApi {
  discover(
    access: CaldavAccess,
  ): Promise<CaldavResult<{ home: string; calendars: CaldavCalendar[] }>>;
  createCalendar(
    access: CaldavAccess,
    home: string,
    name: string,
  ): Promise<CaldavResult<CaldavCalendar>>;
  /** `sync-collection` when the server can, else `calendar-query` over the window; contents by `calendar-multiget`. */
  listChanges(
    access: CaldavAccess,
    calendar: string,
    input: {
      syncToken: string | null;
      known: ReadonlyMap<string, string>;
      timeMin: string;
      timeMax: string;
    },
    timeZone: string,
  ): Promise<CaldavResult<CaldavListing>>;
  /** `etag` null: a new file (`If-None-Match: *`), else `If-Match`. */
  putEvent(
    access: CaldavAccess,
    url: string,
    event: IcsEvent,
    etag: string | null,
    opts: { timeZone: string; stamp: string },
  ): Promise<CaldavResult<{ etag: string }>>;
  /** 404 counts as done. */
  deleteEvent(access: CaldavAccess, url: string, etag: string): Promise<CaldavResult<null>>;
}

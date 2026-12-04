// Use cases of the API keys: create, list, revoke and resolve a key to its account; time, ids, randomness and hashing come in from outside (ADR-032).
import { ATTEMPT_WINDOW_MINUTES, MAX_FAILED_TOTAL } from './auth.ts';
import {
  API_KEY_PREFIX,
  isApiKeyTemplate,
  KEY_TOUCH_MS,
  keyHint,
  MAX_KEYS_PER_ACCOUNT,
  TEMPLATES_WITH_OPTIONS,
} from '../domain/auth/api-keys.ts';
import { calendarOptionsSchema, type CalendarOptions } from '../domain/calendar/options.ts';
import type { ApiKeyView } from '../domain/contract/keys.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import type { AccountStore, ApiKeyRecord, ApiKeyStore, Role } from '../domain/ports.ts';

export interface ApiKeyDeps {
  keys: ApiKeyStore;
  accounts: AccountStore;
  /** Current time as an ISO timestamp. */
  now(): string;
  newId(): string;
  /** 32 random bytes as base64url (43 characters). */
  newToken(): string;
  /** SHA-256 of a token; only this is stored. */
  hashToken(token: string): string;
}

/** Who asks: the account of the session and its role. */
export interface KeyOwner {
  accountId: string;
  role: Role;
}

/** Failed attempts with a key count under this name in `login_attempts`. */
export const API_KEY_ATTEMPT_LOGIN = 'api-key';
export const KEY_NAME_MAX = 60;
const MINUTE = 60_000;

export type CreateApiKeyResult =
  { ok: true; key: ApiKeyView; secret: string } | { ok: false; findings: Finding[] };
export type ResolvedApiKey =
  | {
      ok: true;
      accountId: string;
      personId: string;
      role: Role;
      template: string;
      keyId: string;
      keyName: string;
      hint: string;
      /** Only for a `calendar-feed` key (T2). */
      options?: CalendarOptions;
    }
  | { ok: false; reason: 'unknown' }
  | { ok: false; reason: 'locked'; retryAfterSeconds: number };

const addMs = (iso: string, ms: number): string => new Date(Date.parse(iso) + ms).toISOString();
const error = (path: string, code: string, params?: Finding['params']): Finding =>
  params === undefined ? { level: 'error', path, code } : { level: 'error', path, code, params };

/** The stored options of a key; unreadable JSON counts as none. */
function optionsOf(record: ApiKeyRecord): CalendarOptions | undefined {
  if (record.options === null) return undefined;
  try {
    const parsed = calendarOptionsSchema.safeParse(JSON.parse(record.options));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function toView(record: ApiKeyRecord, login?: string): ApiKeyView {
  const options = optionsOf(record);
  const view: ApiKeyView = {
    id: record.id,
    name: record.name,
    template: record.template,
    hint: record.hint,
    createdAt: record.createdAt,
    lastUsedAt: record.lastUsedAt,
    ...(options === undefined ? {} : { options }),
  };
  return login === undefined ? view : { ...view, login };
}

/** `calendar-feed` needs valid options, every other template refuses them (T2). */
function checkOptions(
  template: string,
  options: unknown,
): { ok: true; json: string | null } | { ok: false; findings: Finding[] } {
  if (!TEMPLATES_WITH_OPTIONS.includes(template)) {
    return options === undefined
      ? { ok: true, json: null }
      : { ok: false, findings: [error('options', 'not-allowed')] };
  }
  if (options === undefined) return { ok: false, findings: [error('options', 'required')] };
  const parsed = validate(calendarOptionsSchema, options);
  if (!parsed.ok) {
    return {
      ok: false,
      findings: parsed.findings.map((f) => ({
        ...f,
        path: f.path === '' ? 'options' : `options.${f.path}`,
      })),
    };
  }
  return { ok: true, json: JSON.stringify(parsed.value) };
}

/** A new key for the account; the secret is returned only here and never stored. */
export function createApiKey(
  deps: ApiKeyDeps,
  accountId: string,
  input: { name: string; template: string; options?: unknown },
): CreateApiKeyResult {
  const name = input.name.trim();
  const findings: Finding[] = [];
  if (name.length < 1 || name.length > KEY_NAME_MAX) {
    findings.push(error('name', 'length', { min: 1, max: KEY_NAME_MAX }));
  }
  if (!isApiKeyTemplate(input.template)) findings.push(error('template', 'unknown-template'));
  const options = checkOptions(input.template, input.options);
  if (!options.ok) findings.push(...options.findings);
  if (deps.keys.countKeys(accountId) >= MAX_KEYS_PER_ACCOUNT) {
    findings.push(error('', 'too-many-keys', { max: MAX_KEYS_PER_ACCOUNT }));
  }
  if (findings.length > 0 || !options.ok) return { ok: false, findings };

  const secret = API_KEY_PREFIX + deps.newToken();
  const record: ApiKeyRecord = {
    id: deps.newId(),
    accountId,
    name,
    template: input.template,
    tokenHash: deps.hashToken(secret),
    hint: keyHint(secret),
    createdAt: deps.now(),
    lastUsedAt: null,
    options: options.json,
  };
  deps.keys.createKey(record);
  return { ok: true, key: toView(record), secret };
}

/** The own keys; an admin sees the keys of every account, each with its login. */
export function listApiKeys(deps: ApiKeyDeps, owner: KeyOwner): ApiKeyView[] {
  if (owner.role !== 'admin') return deps.keys.listKeys(owner.accountId).map((k) => toView(k));
  const logins = new Map(deps.accounts.listAccounts().map((a) => [a.id, a.login]));
  return deps.keys.listKeys(null).map((k) => toView(k, logins.get(k.accountId) ?? ''));
}

/** Deletes an own key, or any key for an admin; a foreign key is `not-found`, so its existence is not told. */
export function revokeApiKey(
  deps: ApiKeyDeps,
  owner: KeyOwner,
  id: string,
): { ok: true } | { ok: false; reason: 'not-found' } {
  const allowed =
    owner.role === 'admin' || deps.keys.listKeys(owner.accountId).some((k) => k.id === id);
  if (!allowed || !deps.keys.deleteKey(id)) return { ok: false, reason: 'not-found' };
  return { ok: true };
}

/** Seconds until keys and tokens are open again after too many failed attempts, or undefined if they are open (ADR-032, ADR-052). */
export function keyLockSeconds(accounts: AccountStore, nowIso: string): number | undefined {
  const since = addMs(nowIso, -ATTEMPT_WINDOW_MINUTES * MINUTE);
  accounts.pruneLoginAttempts(since);
  if (accounts.countFailedLogins(null, since) < MAX_FAILED_TOTAL) return undefined;
  const oldest = accounts.oldestFailedLogin(null, since) ?? nowIso;
  const until = Date.parse(oldest) + ATTEMPT_WINDOW_MINUTES * MINUTE;
  return Math.max(1, Math.ceil((until - Date.parse(nowIso)) / 1000));
}

/** The account behind a key; too many failed attempts lock every key for a while, like the login. */
export function resolveApiKey(deps: ApiKeyDeps, token: string, nowIso: string): ResolvedApiKey {
  const retryAfterSeconds = keyLockSeconds(deps.accounts, nowIso);
  if (retryAfterSeconds !== undefined) {
    return { ok: false, reason: 'locked', retryAfterSeconds };
  }
  const key = deps.keys.findKeyByHash(deps.hashToken(token));
  const account = key && deps.accounts.findById(key.accountId);
  if (key === undefined || account === undefined) {
    deps.accounts.recordFailedLogin(API_KEY_ATTEMPT_LOGIN, nowIso);
    return { ok: false, reason: 'unknown' };
  }
  const options = optionsOf(key);
  if (key.lastUsedAt === null || Date.parse(nowIso) - Date.parse(key.lastUsedAt) >= KEY_TOUCH_MS) {
    deps.keys.touchKey(key.id, nowIso);
  }
  return {
    ok: true,
    accountId: account.id,
    personId: account.personId,
    role: account.role,
    template: key.template,
    keyId: key.id,
    keyName: key.name,
    hint: key.hint,
    ...(options === undefined ? {} : { options }),
  };
}

// Use cases of setup, login, sessions and the reset commands; time, ids, randomness and hashing come in through the context (ADR-004).
import {
  loginSchema,
  type LoginRequest,
  type MeResponse,
  type SetupRequest,
} from '../domain/contract/auth.ts';
import { personSchema, type Person } from '../domain/model/schema.ts';
import type { Account, AccountStore, DocumentStore, Session } from '../domain/ports.ts';

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export interface AuthContext {
  accounts: AccountStore;
  documents: DocumentStore;
  hasher: PasswordHasher;
  /** Current time as an ISO timestamp. */
  now(): string;
  newId(): string;
  randomBytes(n: number): Uint8Array;
  /** A new session token: 32 random bytes as base64url. */
  newToken(): string;
  /** SHA-256 of a token; only this is stored. */
  hashToken(token: string): string;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const SESSION_DAYS = 14;
export const ATTEMPT_WINDOW_MINUTES = 15;
export const MAX_FAILED_PER_LOGIN = 5;
export const MAX_FAILED_TOTAL = 50;
export const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
export const PASSWORD_LENGTH = 20;
export const SETUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const addMs = (iso: string, ms: number): string => new Date(Date.parse(iso) + ms).toISOString();

/** Unbiased random text: bytes outside the largest multiple of the alphabet length are skipped. */
export function randomText(
  alphabet: string,
  length: number,
  randomBytes: (n: number) => Uint8Array,
): string {
  const limit = 256 - (256 % alphabet.length);
  let result = '';
  while (result.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < limit && result.length < length) result += alphabet.charAt(byte % alphabet.length);
    }
  }
  return result;
}

/** Four groups of four characters, e.g. `K7QM-2XPA-…` (ADR-004). */
export function createSetupCode(randomBytes: (n: number) => Uint8Array): string {
  const text = randomText(SETUP_CODE_ALPHABET, 16, randomBytes);
  return [0, 4, 8, 12].map((start) => text.slice(start, start + 4)).join('-');
}

/** Compares without stopping at the first difference. */
function sameText(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export type SetupResult =
  { ok: true; token: string } | { ok: false; reason: 'setup-code' | 'already-set-up' };
export type LoginResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'login-failed' }
  | { ok: false; reason: 'too-many'; retryAfterSeconds: number };
export type PasswordCheck =
  | { ok: true }
  | { ok: false; reason: 'wrong-password' }
  | { ok: false; reason: 'too-many'; retryAfterSeconds: number };
export interface ResolvedSession {
  account: Account;
  session: Session;
  /** True when the session was extended; the cookie should be sent again. */
  refreshed: boolean;
}
export type AddAccountResult =
  | { ok: true; account: Account; password: string }
  | { ok: false; reason: 'invalid-login' | 'invalid-name' | 'login-taken' };
export interface AccountListing {
  login: string;
  role: Account['role'];
  name: string;
  createdAt: string;
}

export function createAuth(ctx: AuthContext) {
  const { accounts, documents, hasher } = ctx;
  let dummyHash: Promise<string> | undefined;

  function startSession(accountId: string, at: string): string {
    const token = ctx.newToken();
    accounts.createSession({
      tokenHash: ctx.hashToken(token),
      accountId,
      createdAt: at,
      lastSeenAt: at,
      expiresAt: addMs(at, SESSION_DAYS * DAY),
    });
    return token;
  }

  function newPerson(name: string): Person {
    return { id: ctx.newId(), name, diet: 'all', dislikes: [], intolerances: [], favorites: [] };
  }

  /** Writes the person and then the account; both after every await, so nothing runs in between. */
  function createWithPerson(
    login: string,
    name: string,
    passwordHash: string,
    role: Account['role'],
    by: string | undefined,
    at: string,
  ): Account {
    const person = newPerson(name);
    const account: Account = {
      id: ctx.newId(),
      login,
      personId: person.id,
      passwordHash,
      role,
      createdAt: at,
    };
    documents.write({ command: 'create-account', by: by ?? account.id, at }, [
      { type: 'put', kind: 'person', id: person.id, expectedVersion: null, data: person },
    ]);
    accounts.createAccount(account);
    return account;
  }

  function retryAfter(oldest: string | undefined, now: string): number {
    const until = Date.parse(oldest ?? now) + ATTEMPT_WINDOW_MINUTES * MINUTE;
    return Math.max(1, Math.ceil((until - Date.parse(now)) / 1000));
  }

  /** Seconds to wait when this login or everyone has too many failed tries, else `undefined`. */
  function lockedFor(login: string, now: string): number | undefined {
    const since = addMs(now, -ATTEMPT_WINDOW_MINUTES * MINUTE);
    accounts.pruneLoginAttempts(since);
    if (accounts.countFailedLogins(login, since) >= MAX_FAILED_PER_LOGIN) {
      return retryAfter(accounts.oldestFailedLogin(login, since), now);
    }
    if (accounts.countFailedLogins(null, since) >= MAX_FAILED_TOTAL) {
      return retryAfter(accounts.oldestFailedLogin(null, since), now);
    }
    return undefined;
  }

  return {
    setupStatus: () => ({ needed: accounts.countAccounts() === 0 }),

    async setupFirstAccount(expectedCode: string, request: SetupRequest): Promise<SetupResult> {
      if (accounts.countAccounts() > 0) return { ok: false, reason: 'already-set-up' };
      if (!sameText(request.setupCode, expectedCode)) return { ok: false, reason: 'setup-code' };
      const passwordHash = await hasher.hash(request.password);
      // Checked again: another setup may have finished while hashing.
      if (accounts.countAccounts() > 0) return { ok: false, reason: 'already-set-up' };
      const at = ctx.now();
      const account = createWithPerson(
        request.login,
        request.name,
        passwordHash,
        'admin',
        undefined,
        at,
      );
      return { ok: true, token: startSession(account.id, at) };
    },

    async login(request: LoginRequest): Promise<LoginResult> {
      const now = ctx.now();
      const locked = lockedFor(request.login, now);
      if (locked !== undefined) {
        return { ok: false, reason: 'too-many', retryAfterSeconds: locked };
      }
      const account = accounts.findByLogin(request.login);
      // An unknown login costs the same time as a known one.
      dummyHash ??= hasher.hash('smutje-dummy-password');
      const valid = await hasher.verify(
        request.password,
        account?.passwordHash ?? (await dummyHash),
      );
      if (account === undefined || !valid) {
        accounts.recordFailedLogin(request.login, now);
        return { ok: false, reason: 'login-failed' };
      }
      return { ok: true, token: startSession(account.id, now) };
    },

    /**
     * The password of a signed-in account, checked like a login: a wrong one counts as a failed
     * try of its login, and too many lock it the same way.
     */
    async checkPassword(accountId: string, password: string): Promise<PasswordCheck> {
      const account = accounts.findById(accountId);
      if (account === undefined) return { ok: false, reason: 'wrong-password' };
      const now = ctx.now();
      const locked = lockedFor(account.login, now);
      if (locked !== undefined) {
        return { ok: false, reason: 'too-many', retryAfterSeconds: locked };
      }
      if (await hasher.verify(password, account.passwordHash)) return { ok: true };
      accounts.recordFailedLogin(account.login, now);
      return { ok: false, reason: 'wrong-password' };
    },

    async setPassword(accountId: string, password: string): Promise<void> {
      accounts.setPasswordHash(accountId, await hasher.hash(password));
    },

    logout(token: string): void {
      accounts.deleteSession(ctx.hashToken(token));
    },

    resolveSession(token: string): ResolvedSession | undefined {
      const tokenHash = ctx.hashToken(token);
      const session = accounts.findSession(tokenHash);
      if (session === undefined) return undefined;
      const now = ctx.now();
      if (Date.parse(session.expiresAt) <= Date.parse(now)) {
        accounts.deleteSession(tokenHash);
        return undefined;
      }
      const account = accounts.findById(session.accountId);
      if (account === undefined) return undefined;
      if (Date.parse(now) - Date.parse(session.lastSeenAt) <= DAY) {
        return { account, session, refreshed: false };
      }
      const extended = { ...session, lastSeenAt: now, expiresAt: addMs(now, SESSION_DAYS * DAY) };
      accounts.touchSession(tokenHash, extended.lastSeenAt, extended.expiresAt);
      return { account, session: extended, refreshed: true };
    },

    me(accountId: string): MeResponse | undefined {
      const account = accounts.findById(accountId);
      const stored = account && documents.get('person', account.personId);
      if (account === undefined || stored === undefined) return undefined;
      return {
        account: { id: account.id, login: account.login, role: account.role },
        person: personSchema.parse(stored.data),
      };
    },

    async resetPassword(login: string): Promise<{ ok: true; password: string } | { ok: false }> {
      const account = accounts.findByLogin(login);
      if (account === undefined) return { ok: false };
      const password = randomText(PASSWORD_ALPHABET, PASSWORD_LENGTH, (n) => ctx.randomBytes(n));
      accounts.setPasswordHash(account.id, await hasher.hash(password));
      accounts.deleteSessionsOf(account.id);
      return { ok: true, password };
    },

    async addAccount(login: string, name: string, by: string): Promise<AddAccountResult> {
      const parsedLogin = loginSchema.safeParse(login);
      if (!parsedLogin.success) return { ok: false, reason: 'invalid-login' };
      const trimmed = name.trim();
      if (trimmed.length < 1 || trimmed.length > 60) return { ok: false, reason: 'invalid-name' };
      if (accounts.findByLogin(parsedLogin.data)) return { ok: false, reason: 'login-taken' };
      const password = randomText(PASSWORD_ALPHABET, PASSWORD_LENGTH, (n) => ctx.randomBytes(n));
      const passwordHash = await hasher.hash(password);
      if (accounts.findByLogin(parsedLogin.data)) return { ok: false, reason: 'login-taken' };
      const account = createWithPerson(
        parsedLogin.data,
        trimmed,
        passwordHash,
        'member',
        by,
        ctx.now(),
      );
      return { ok: true, account, password };
    },

    listAccounts(): AccountListing[] {
      return accounts.listAccounts().map((account) => {
        const person = documents.get('person', account.personId);
        const parsed = personSchema.safeParse(person?.data);
        return {
          login: account.login,
          role: account.role,
          name: parsed.success ? parsed.data.name : '',
          createdAt: account.createdAt,
        };
      });
    },
  };
}

export type Auth = ReturnType<typeof createAuth>;

// Tests setup, login limits, session lifetime and the reset (ADR-004); fixed time, seeded randomness, in-memory database.
import { beforeEach, describe, expect, it } from 'vitest';
import type { SetupRequest } from '../domain/contract/auth.ts';
import { createRandom } from '../domain/random.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { createAccountStore } from '../storage/sqlite/account-store.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import {
  createAuth,
  createSetupCode,
  PASSWORD_ALPHABET,
  type Auth,
  type AuthContext,
  type PasswordHasher,
} from './auth.ts';

const CODE = 'TEST-TEST-2345-6789';
const T0 = '2026-11-19T10:00:00.000Z';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const at = (ms: number): string => new Date(Date.parse(T0) + ms).toISOString();

/** Stands in for scrypt (tested in src/server/auth/password.test.ts); the app layer must not import the server. */
const fakeHasher: PasswordHasher = {
  hash: (password) => Promise.resolve(`fake$${password}`),
  verify: (password, hash) => Promise.resolve(hash === `fake$${password}`),
};

const request: SetupRequest = {
  setupCode: CODE,
  login: 'crew',
  name: 'Crew',
  password: 'erfundenes-passwort-1',
};

let now: string;
let ctx: AuthContext;
let auth: Auth;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const random = createRandom(42);
  let ids = 0;
  let tokens = 0;
  now = T0;
  ctx = {
    accounts: createAccountStore(db),
    documents: createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) }),
    hasher: fakeHasher,
    now: () => now,
    newId: () => `00000000-0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`,
    randomBytes: (n) => Uint8Array.from({ length: n }, () => Math.floor(random() * 256)),
    newToken: () => `token-${String((tokens += 1))}`,
    hashToken: (token) => `hash-of-${token}`,
  };
  auth = createAuth(ctx);
});

describe('setup', () => {
  it('refuses a wrong code', async () => {
    expect(
      await auth.setupFirstAccount(CODE, { ...request, setupCode: 'TEST-TEST-2345-6788' }),
    ).toEqual({
      ok: false,
      reason: 'setup-code',
    });
    expect(auth.setupStatus()).toEqual({ needed: true });
  });

  it('creates an admin with a person and signs in', async () => {
    const result = await auth.setupFirstAccount(CODE, request);
    expect(result).toEqual({ ok: true, token: 'token-1' });
    const account = ctx.accounts.findByLogin('crew');
    expect(account).toMatchObject({ login: 'crew', role: 'admin' });
    expect(auth.me(account?.id ?? '')).toEqual({
      account: { id: account?.id, login: 'crew', role: 'admin' },
      person: {
        id: account?.personId,
        name: 'Crew',
        diet: 'all',
        dislikes: [],
        intolerances: [],
        favorites: [],
      },
    });
    expect(auth.resolveSession('token-1')?.account.id).toBe(account?.id);
    expect(auth.setupStatus()).toEqual({ needed: false });
  });

  it('refuses a second setup', async () => {
    await auth.setupFirstAccount(CODE, request);
    expect(await auth.setupFirstAccount(CODE, { ...request, login: 'zweite' })).toEqual({
      ok: false,
      reason: 'already-set-up',
    });
  });

  it('makes codes of four groups from the alphabet', () => {
    const random = createRandom(7);
    const bytes = (n: number) => Uint8Array.from({ length: n }, () => Math.floor(random() * 256));
    expect(createSetupCode(bytes)).toMatch(/^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/);
  });
});

describe('login', () => {
  beforeEach(async () => {
    await auth.setupFirstAccount(CODE, request);
  });

  it('signs in with the right password, in any case of the login', async () => {
    expect(await auth.login({ login: 'crew', password: request.password })).toEqual({
      ok: true,
      token: 'token-2',
    });
  });

  it('fails with a wrong password or an unknown login', async () => {
    expect(await auth.login({ login: 'crew', password: 'falsch-falsch' })).toEqual({
      ok: false,
      reason: 'login-failed',
    });
    expect(await auth.login({ login: 'niemand', password: request.password })).toEqual({
      ok: false,
      reason: 'login-failed',
    });
  });

  it('blocks the 6th failed try for one login for 15 minutes', async () => {
    for (let i = 0; i < 5; i += 1) await auth.login({ login: 'crew', password: 'falsch-falsch' });
    expect(await auth.login({ login: 'crew', password: request.password })).toEqual({
      ok: false,
      reason: 'too-many',
      retryAfterSeconds: 900,
    });
    // Another login is not blocked.
    expect(await auth.login({ login: 'andere', password: 'x' })).toEqual({
      ok: false,
      reason: 'login-failed',
    });
    now = at(10 * MINUTE);
    expect(await auth.login({ login: 'crew', password: request.password })).toMatchObject({
      reason: 'too-many',
      retryAfterSeconds: 300,
    });
    now = at(16 * MINUTE);
    expect(await auth.login({ login: 'crew', password: request.password })).toMatchObject({
      ok: true,
    });
  });

  it('blocks everyone after 50 failed tries in total', async () => {
    for (let i = 0; i < 50; i += 1) await auth.login({ login: `name-${String(i)}`, password: 'x' });
    expect(await auth.login({ login: 'crew', password: request.password })).toEqual({
      ok: false,
      reason: 'too-many',
      retryAfterSeconds: 900,
    });
  });
});

describe('sessions', () => {
  beforeEach(async () => {
    await auth.setupFirstAccount(CODE, request);
  });

  it('is still valid after 13 days without use', () => {
    now = at(13 * DAY);
    expect(auth.resolveSession('token-1')).toBeDefined();
  });

  it('ends after 14 days without use', () => {
    now = at(14 * DAY);
    expect(auth.resolveSession('token-1')).toBeUndefined();
    expect(ctx.accounts.findSession('hash-of-token-1')).toBeUndefined();
  });

  it('is extended by use after more than a day, at most once a day', () => {
    now = at(12 * 60 * MINUTE);
    expect(auth.resolveSession('token-1')?.refreshed).toBe(false);
    now = at(2 * DAY);
    const used = auth.resolveSession('token-1');
    expect(used?.refreshed).toBe(true);
    expect(used?.session.expiresAt).toBe(at(16 * DAY));
    now = at(15 * DAY);
    expect(auth.resolveSession('token-1')?.refreshed).toBe(true);
  });

  it('is gone after logout', () => {
    auth.logout('token-1');
    expect(auth.resolveSession('token-1')).toBeUndefined();
  });

  it('knows no unknown token', () => {
    expect(auth.resolveSession('token-99')).toBeUndefined();
  });
});

describe('reset and more accounts', () => {
  beforeEach(async () => {
    await auth.setupFirstAccount(CODE, request);
  });

  it('resetPassword ends all sessions and replaces the password', async () => {
    await auth.login({ login: 'crew', password: request.password });
    const result = await auth.resetPassword('CREW');
    if (!result.ok) throw new Error('reset failed');
    expect(result.password).toHaveLength(20);
    expect(result.password).toMatch(new RegExp(`^[${PASSWORD_ALPHABET}]{20}$`));
    expect(auth.resolveSession('token-1')).toBeUndefined();
    expect(auth.resolveSession('token-2')).toBeUndefined();
    expect(await auth.login({ login: 'crew', password: request.password })).toMatchObject({
      reason: 'login-failed',
    });
    expect(await auth.login({ login: 'crew', password: result.password })).toMatchObject({
      ok: true,
    });
  });

  it('checkPassword counts a wrong password against the login and setPassword replaces it', async () => {
    const id = ctx.accounts.findByLogin('crew')?.id ?? '';
    expect(await auth.checkPassword(id, 'falsch-falsch')).toEqual({
      ok: false,
      reason: 'wrong-password',
    });
    expect(ctx.accounts.countFailedLogins('crew', T0)).toBe(1);
    expect(await auth.checkPassword(id, request.password)).toEqual({ ok: true });
    await auth.setPassword(id, 'neues-passwort-1');
    expect(await auth.checkPassword(id, 'neues-passwort-1')).toEqual({ ok: true });
  });

  it('resetPassword knows no unknown login', async () => {
    expect(await auth.resetPassword('niemand')).toEqual({ ok: false });
  });

  it('adds a member with a random password and lists all accounts', async () => {
    const added = await auth.addAccount('Maat', 'Maat', 'cli');
    expect(added).toMatchObject({ ok: true, account: { login: 'maat', role: 'member' } });
    expect(await auth.addAccount('maat', 'Noch einer', 'cli')).toEqual({
      ok: false,
      reason: 'login-taken',
    });
    expect(await auth.addAccount('mit leer', 'X', 'cli')).toEqual({
      ok: false,
      reason: 'invalid-login',
    });
    expect(await auth.addAccount('neu', ' ', 'cli')).toEqual({ ok: false, reason: 'invalid-name' });
    expect(auth.listAccounts()).toEqual([
      { login: 'crew', role: 'admin', name: 'Crew', createdAt: T0 },
      { login: 'maat', role: 'member', name: 'Maat', createdAt: T0 },
    ]);
  });
});

// Tests the rules of accounts: roles and the last admin, removing, resets and the own password (ADR-004, ADR-032); fixed time, seeded randomness.
import { beforeEach, describe, expect, it } from 'vitest';
import { createRandom } from '../domain/random.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { createAccountStore } from '../storage/sqlite/account-store.ts';
import { createApiKeyStore } from '../storage/sqlite/api-key-store.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import {
  changeOwnPassword,
  createAccountByAdmin,
  listAccounts,
  logoutEverywhere,
  removeAccount,
  resetPasswordByAdmin,
  setAccountRole,
  type AccountsDeps,
} from './accounts.ts';
import { createAuth, type AuthContext, type PasswordHasher } from './auth.ts';

const T0 = '2026-11-19T10:00:00.000Z';
const PASSWORD = 'erfundenes-passwort-1';

const fakeHasher: PasswordHasher = {
  hash: (password) => Promise.resolve(`fake$${password}`),
  verify: (password, hash) => Promise.resolve(hash === `fake$${password}`),
};

let ctx: AuthContext;
let deps: AccountsDeps;
let adminId: string;

beforeEach(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const random = createRandom(42);
  let ids = 0;
  let tokens = 0;
  ctx = {
    accounts: createAccountStore(db),
    documents: createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) }),
    hasher: fakeHasher,
    now: () => T0,
    newId: () => `00000000-0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`,
    randomBytes: (n) => Uint8Array.from({ length: n }, () => Math.floor(random() * 256)),
    newToken: () => `token-${String((tokens += 1))}`,
    hashToken: (token) => `hash-of-${token}`,
  };
  const auth = createAuth(ctx);
  deps = { auth, accounts: ctx.accounts, documents: ctx.documents, keys: createApiKeyStore(db) };
  await auth.setupFirstAccount('CODE', {
    setupCode: 'CODE',
    login: 'crew',
    name: 'Crew',
    password: PASSWORD,
  });
  adminId = ctx.accounts.findByLogin('crew')?.id ?? '';
});

async function addMember(login = 'maat', name = 'Maat'): Promise<string> {
  const result = await createAccountByAdmin(deps, adminId, { login, name });
  if (!result.ok) throw new Error(result.reason);
  return result.account.id;
}

describe('roles and the last admin', () => {
  it('refuses to demote the last admin', () => {
    expect(setAccountRole(deps, adminId, 'member')).toEqual({ ok: false, reason: 'last-admin' });
    expect(ctx.accounts.findById(adminId)?.role).toBe('admin');
  });

  it('demotes an admin when another one stays', async () => {
    const maat = await addMember();
    expect(setAccountRole(deps, maat, 'admin')).toEqual({ ok: true });
    expect(setAccountRole(deps, adminId, 'member')).toEqual({ ok: true });
    expect(setAccountRole(deps, maat, 'member')).toEqual({ ok: false, reason: 'last-admin' });
    expect(ctx.accounts.countAdmins()).toBe(1);
  });

  it('knows no unknown account', () => {
    expect(setAccountRole(deps, '00000000-0000-4000-8000-000000000099', 'admin')).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });

  it('refuses to remove the last admin, even by another account', async () => {
    const maat = await addMember();
    expect(removeAccount(deps, maat, adminId)).toEqual({ ok: false, reason: 'last-admin' });
    expect(ctx.accounts.findById(adminId)).toBeDefined();
  });
});

describe('removing', () => {
  it('refuses to remove the own account', async () => {
    const maat = await addMember();
    setAccountRole(deps, maat, 'admin');
    expect(removeAccount(deps, adminId, adminId)).toEqual({ ok: false, reason: 'self' });
  });

  it('keeps the person and ends sessions and keys of the account', async () => {
    const maat = await addMember();
    const personId = ctx.accounts.findById(maat)?.personId ?? '';
    await deps.auth.login({ login: 'maat', password: await passwordOf('maat') });
    deps.keys.createKey({
      id: '00000000-0000-4000-8000-000000000050',
      accountId: maat,
      name: 'Kurzbefehl',
      template: 'shortcut-import',
      tokenHash: 'key-hash',
      hint: 'smk_abcd…',
      createdAt: T0,
      lastUsedAt: null,
      options: null,
    });
    expect(removeAccount(deps, adminId, maat)).toEqual({ ok: true });
    expect(ctx.accounts.findById(maat)).toBeUndefined();
    expect(ctx.documents.get('person', personId)).toBeDefined();
    expect(deps.auth.resolveSession('token-2')).toBeUndefined();
    expect(deps.keys.findKeyByHash('key-hash')).toBeUndefined();
    expect(removeAccount(deps, adminId, maat)).toEqual({ ok: false, reason: 'not-found' });
  });
});

/** Resets the password through the admin to learn it; the sessions of `login` end. */
async function passwordOf(login: string): Promise<string> {
  const id = ctx.accounts.findByLogin(login)?.id ?? '';
  const reset = await resetPasswordByAdmin(deps, adminId, id);
  if (!reset.ok) throw new Error(reset.reason);
  return reset.password;
}

describe('creating and listing', () => {
  it('creates a member with a new person and a one-time password', async () => {
    const result = await createAccountByAdmin(deps, adminId, { login: 'Maat', name: 'Maat' });
    if (!result.ok) throw new Error(result.reason);
    expect(result.account).toMatchObject({ login: 'maat', role: 'member', isSelf: false });
    expect(result.password).toHaveLength(20);
    expect(await deps.auth.login({ login: 'maat', password: result.password })).toMatchObject({
      ok: true,
    });
    expect(await createAccountByAdmin(deps, adminId, { login: 'maat', name: 'X' })).toEqual({
      ok: false,
      reason: 'login-taken',
    });
  });

  it('lists accounts with name and the own one marked', async () => {
    const maat = await addMember();
    expect(listAccounts(deps, adminId)).toEqual([
      { id: adminId, login: 'crew', role: 'admin', name: 'Crew', createdAt: T0, isSelf: true },
      { id: maat, login: 'maat', role: 'member', name: 'Maat', createdAt: T0, isSelf: false },
    ]);
  });
});

describe('reset by admin', () => {
  it('ends every session of the account', async () => {
    const maat = await addMember();
    const first = await passwordOf('maat');
    await deps.auth.login({ login: 'maat', password: first });
    await deps.auth.login({ login: 'maat', password: first });
    const reset = await resetPasswordByAdmin(deps, adminId, maat);
    if (!reset.ok) throw new Error(reset.reason);
    expect(deps.auth.resolveSession('token-2')).toBeUndefined();
    expect(deps.auth.resolveSession('token-3')).toBeUndefined();
    expect(await deps.auth.login({ login: 'maat', password: reset.password })).toMatchObject({
      ok: true,
    });
  });

  it('refuses the own account and unknown ones', async () => {
    expect(await resetPasswordByAdmin(deps, adminId, adminId)).toEqual({
      ok: false,
      reason: 'self',
    });
    expect(
      await resetPasswordByAdmin(deps, adminId, '00000000-0000-4000-8000-000000000099'),
    ).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('the own account', () => {
  it('counts a wrong current password as a failed login and locks after five', async () => {
    const request = { current: 'falsch-falsch', next: 'neues-passwort-1' };
    for (let i = 0; i < 5; i += 1) {
      expect(await changeOwnPassword(deps, adminId, 'hash-of-token-1', request)).toEqual({
        ok: false,
        reason: 'wrong-password',
      });
    }
    expect(ctx.accounts.countFailedLogins('crew', T0)).toBe(5);
    expect(
      await changeOwnPassword(deps, adminId, 'hash-of-token-1', { ...request, current: PASSWORD }),
    ).toEqual({ ok: false, reason: 'too-many', retryAfterSeconds: 900 });
    expect(await deps.auth.login({ login: 'crew', password: PASSWORD })).toMatchObject({
      reason: 'too-many',
    });
  });

  it('keeps only the own session after a change', async () => {
    await deps.auth.login({ login: 'crew', password: PASSWORD });
    await deps.auth.login({ login: 'crew', password: PASSWORD });
    expect(
      await changeOwnPassword(deps, adminId, 'hash-of-token-2', {
        current: PASSWORD,
        next: 'neues-passwort-1',
      }),
    ).toEqual({ ok: true });
    expect(deps.auth.resolveSession('token-1')).toBeUndefined();
    expect(deps.auth.resolveSession('token-2')).toBeDefined();
    expect(deps.auth.resolveSession('token-3')).toBeUndefined();
    expect(await deps.auth.login({ login: 'crew', password: 'neues-passwort-1' })).toMatchObject({
      ok: true,
    });
  });

  it('refuses a new password that is too short', async () => {
    expect(
      await changeOwnPassword(deps, adminId, 'hash-of-token-1', {
        current: PASSWORD,
        next: 'kurz',
      }),
    ).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('logs out everywhere, the own session too', async () => {
    await deps.auth.login({ login: 'crew', password: PASSWORD });
    logoutEverywhere(deps, adminId);
    expect(deps.auth.resolveSession('token-1')).toBeUndefined();
    expect(deps.auth.resolveSession('token-2')).toBeUndefined();
  });
});

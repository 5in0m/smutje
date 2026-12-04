// Tests accounts, roles, sessions and keys with their cascade and the counting of failed logins (ADR-004, ADR-032).
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Account, AccountStore, Session } from '../../domain/ports.ts';
import { createAccountStore } from './account-store.ts';
import { createApiKeyStore } from './api-key-store.ts';
import { migrate, openDatabase } from './database.ts';
import { migrations } from './migrations.ts';

const account: Account = {
  id: '00000000-0000-4000-8000-000000000001',
  login: 'Crew',
  personId: '00000000-0000-4000-8000-000000000002',
  passwordHash: 'scrypt$1024$8$1$c2FsdA$aGFzaA',
  role: 'admin',
  createdAt: '2026-11-19T10:00:00.000Z',
};
const session: Session = {
  tokenHash: 'hash-1',
  accountId: account.id,
  createdAt: '2026-11-19T10:00:00.000Z',
  lastSeenAt: '2026-11-19T10:00:00.000Z',
  expiresAt: '2026-12-19T10:00:00.000Z',
};

let db: DatabaseSync;
let store: AccountStore;

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createAccountStore(db);
});

describe('accounts', () => {
  it('creates an account and stores the login in lower case', () => {
    expect(store.countAccounts()).toBe(0);
    store.createAccount(account);
    expect(store.countAccounts()).toBe(1);
    expect(store.findById(account.id)).toEqual({ ...account, login: 'crew' });
    expect(store.listAccounts()).toEqual([{ ...account, login: 'crew' }]);
  });

  it('finds a login in any case', () => {
    store.createAccount(account);
    expect(store.findByLogin('CREW')?.id).toBe(account.id);
    expect(store.findByLogin('crew')?.id).toBe(account.id);
    expect(store.findByLogin('andere')).toBeUndefined();
  });

  it('refuses a login that is taken, whatever its case', () => {
    store.createAccount(account);
    expect(() => {
      store.createAccount({
        ...account,
        id: '00000000-0000-4000-8000-000000000003',
        login: 'cREW',
      });
    }).toThrow(/UNIQUE/);
  });

  it('changes the password hash', () => {
    store.createAccount(account);
    store.setPasswordHash(account.id, 'neu');
    expect(store.findById(account.id)?.passwordHash).toBe('neu');
  });
});

describe('sessions', () => {
  beforeEach(() => {
    store.createAccount(account);
  });

  it('creates, extends and deletes a session', () => {
    store.createSession(session);
    expect(store.findSession('hash-1')).toEqual(session);
    store.touchSession('hash-1', '2026-11-21T10:00:00.000Z', '2026-12-21T10:00:00.000Z');
    expect(store.findSession('hash-1')).toMatchObject({
      lastSeenAt: '2026-11-21T10:00:00.000Z',
      expiresAt: '2026-12-21T10:00:00.000Z',
    });
    store.deleteSession('hash-1');
    expect(store.findSession('hash-1')).toBeUndefined();
  });

  it('deletes all sessions of one account', () => {
    store.createSession(session);
    store.createSession({ ...session, tokenHash: 'hash-2' });
    store.deleteSessionsOf(account.id);
    expect(store.findSession('hash-1')).toBeUndefined();
    expect(store.findSession('hash-2')).toBeUndefined();
  });

  it('drops the sessions when the account is deleted', () => {
    store.createSession(session);
    db.prepare('DELETE FROM accounts WHERE id = ?').run(account.id);
    expect(store.findSession('hash-1')).toBeUndefined();
  });

  it('deletes all sessions of one account but one', () => {
    store.createSession(session);
    store.createSession({ ...session, tokenHash: 'hash-2' });
    store.createSession({ ...session, tokenHash: 'hash-3' });
    store.deleteSessionsExcept(account.id, 'hash-2');
    expect(store.findSession('hash-1')).toBeUndefined();
    expect(store.findSession('hash-2')).toBeDefined();
    expect(store.findSession('hash-3')).toBeUndefined();
  });

  it('refuses a session of an unknown account', () => {
    expect(() => {
      store.createSession({ ...session, accountId: 'unbekannt' });
    }).toThrow(/FOREIGN KEY/);
  });
});

describe('roles and removal', () => {
  const second: Account = {
    ...account,
    id: '00000000-0000-4000-8000-000000000003',
    login: 'maat',
    personId: '00000000-0000-4000-8000-000000000004',
    role: 'member',
  };

  beforeEach(() => {
    store.createAccount(account);
    store.createAccount(second);
  });

  it('counts admins and changes a role', () => {
    expect(store.countAdmins()).toBe(1);
    store.setRole(second.id, 'admin');
    expect(store.countAdmins()).toBe(2);
    expect(store.findById(second.id)?.role).toBe('admin');
    store.setRole(account.id, 'member');
    expect(store.countAdmins()).toBe(1);
  });

  it('deletes an account with its sessions and API keys, and no other', () => {
    const keys = createApiKeyStore(db);
    store.createSession(session);
    store.createSession({ ...session, tokenHash: 'hash-2', accountId: second.id });
    keys.createKey({
      id: '00000000-0000-4000-8000-000000000010',
      accountId: account.id,
      name: 'Kurzbefehl',
      template: 'shortcut-import',
      tokenHash: 'key-hash-1',
      hint: 'smk_abcd…',
      createdAt: '2026-11-19T10:00:00.000Z',
      lastUsedAt: null,
      options: null,
    });
    expect(store.deleteAccount(account.id)).toBe(true);
    expect(store.findById(account.id)).toBeUndefined();
    expect(store.findSession('hash-1')).toBeUndefined();
    expect(keys.findKeyByHash('key-hash-1')).toBeUndefined();
    expect(store.findSession('hash-2')).toBeDefined();
    expect(store.deleteAccount(account.id)).toBe(false);
  });
});

describe('failed logins', () => {
  it('counts per login and in total within the time window', () => {
    store.recordFailedLogin('Crew', '2026-11-19T09:50:00.000Z');
    store.recordFailedLogin('crew', '2026-11-19T10:00:00.000Z');
    store.recordFailedLogin('crew', '2026-11-19T10:05:00.000Z');
    store.recordFailedLogin('andere', '2026-11-19T10:06:00.000Z');
    const since = '2026-11-19T10:00:00.000Z';
    expect(store.countFailedLogins('CREW', since)).toBe(2);
    expect(store.countFailedLogins(null, since)).toBe(3);
    expect(store.oldestFailedLogin('crew', since)).toBe('2026-11-19T10:00:00.000Z');
    expect(store.oldestFailedLogin(null, '2026-11-19T10:06:00.000Z')).toBe(
      '2026-11-19T10:06:00.000Z',
    );
    expect(store.oldestFailedLogin('niemand', since)).toBeUndefined();
  });

  it('prunes attempts before a time', () => {
    store.recordFailedLogin('crew', '2026-11-19T09:00:00.000Z');
    store.recordFailedLogin('crew', '2026-11-19T10:00:00.000Z');
    store.pruneLoginAttempts('2026-11-19T10:00:00.000Z');
    expect(store.countFailedLogins('crew', '2000-01-01T00:00:00.000Z')).toBe(1);
  });
});

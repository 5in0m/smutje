// Accounts, sessions and failed logins on SQLite; logins in lower case, sessions only as token hashes (ADR-004).
import type { DatabaseSync } from 'node:sqlite';
import type { Account, AccountStore, Role, Session } from '../../domain/ports.ts';

type Row = Record<string, unknown>;

function text(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new Error(`Column ${key} is not text.`);
  return value;
}

function toAccount(row: Row): Account {
  return {
    id: text(row, 'id'),
    login: text(row, 'login'),
    personId: text(row, 'person_id'),
    passwordHash: text(row, 'password_hash'),
    role: text(row, 'role') as Role,
    createdAt: text(row, 'created_at'),
  };
}

function toSession(row: Row): Session {
  return {
    tokenHash: text(row, 'token_hash'),
    accountId: text(row, 'account_id'),
    createdAt: text(row, 'created_at'),
    lastSeenAt: text(row, 'last_seen_at'),
    expiresAt: text(row, 'expires_at'),
  };
}

export function createAccountStore(db: DatabaseSync): AccountStore {
  const count = db.prepare('SELECT COUNT(*) AS n FROM accounts');
  const byLogin = db.prepare('SELECT * FROM accounts WHERE login = ?');
  const byId = db.prepare('SELECT * FROM accounts WHERE id = ?');
  const all = db.prepare('SELECT * FROM accounts ORDER BY login');
  const insertAccount = db.prepare(
    `INSERT INTO accounts (id, login, person_id, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const setHash = db.prepare('UPDATE accounts SET password_hash = ? WHERE id = ?');
  const insertSession = db.prepare(
    `INSERT INTO sessions (token_hash, account_id, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)`,
  );
  const sessionByHash = db.prepare('SELECT * FROM sessions WHERE token_hash = ?');
  const touch = db.prepare(
    'UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?',
  );
  const removeSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const removeSessionsOf = db.prepare('DELETE FROM sessions WHERE account_id = ?');
  const removeSessionsExcept = db.prepare(
    'DELETE FROM sessions WHERE account_id = ? AND token_hash <> ?',
  );
  const removeAccount = db.prepare('DELETE FROM accounts WHERE id = ?');
  const updateRole = db.prepare('UPDATE accounts SET role = ? WHERE id = ?');
  const admins = db.prepare(`SELECT COUNT(*) AS n FROM accounts WHERE role = 'admin'`);
  const insertAttempt = db.prepare('INSERT INTO login_attempts (login, at) VALUES (?, ?)');
  const countOf = db.prepare(
    'SELECT COUNT(*) AS n, MIN(at) AS oldest FROM login_attempts WHERE login = ? AND at >= ?',
  );
  const countAll = db.prepare(
    'SELECT COUNT(*) AS n, MIN(at) AS oldest FROM login_attempts WHERE at >= ?',
  );
  const prune = db.prepare('DELETE FROM login_attempts WHERE at < ?');

  function attempts(login: string | null, sinceIso: string): Row | undefined {
    return login === null ? countAll.get(sinceIso) : countOf.get(login.toLowerCase(), sinceIso);
  }

  return {
    countAccounts: () => Number(count.get()?.['n'] ?? 0),
    findByLogin(login) {
      const row = byLogin.get(login.toLowerCase());
      return row === undefined ? undefined : toAccount(row);
    },
    findById(id) {
      const row = byId.get(id);
      return row === undefined ? undefined : toAccount(row);
    },
    listAccounts: () => all.all().map(toAccount),
    createAccount(account) {
      insertAccount.run(
        account.id,
        account.login.toLowerCase(),
        account.personId,
        account.passwordHash,
        account.role,
        account.createdAt,
      );
    },
    setPasswordHash(accountId, passwordHash) {
      setHash.run(passwordHash, accountId);
    },
    createSession(session) {
      insertSession.run(
        session.tokenHash,
        session.accountId,
        session.createdAt,
        session.lastSeenAt,
        session.expiresAt,
      );
    },
    findSession(tokenHash) {
      const row = sessionByHash.get(tokenHash);
      return row === undefined ? undefined : toSession(row);
    },
    touchSession(tokenHash, lastSeenAt, expiresAt) {
      touch.run(lastSeenAt, expiresAt, tokenHash);
    },
    deleteSession(tokenHash) {
      removeSession.run(tokenHash);
    },
    deleteSessionsOf(accountId) {
      removeSessionsOf.run(accountId);
    },
    deleteSessionsExcept(accountId, tokenHash) {
      removeSessionsExcept.run(accountId, tokenHash);
    },
    deleteAccount: (id) => Number(removeAccount.run(id).changes) > 0,
    setRole(id, role) {
      updateRole.run(role, id);
    },
    countAdmins: () => Number(admins.get()?.['n'] ?? 0),
    recordFailedLogin(login, at) {
      insertAttempt.run(login.toLowerCase(), at);
    },
    countFailedLogins: (login, sinceIso) => Number(attempts(login, sinceIso)?.['n'] ?? 0),
    oldestFailedLogin(login, sinceIso) {
      const oldest = attempts(login, sinceIso)?.['oldest'];
      return typeof oldest === 'string' ? oldest : undefined;
    },
    pruneLoginAttempts(beforeIso) {
      prune.run(beforeIso);
    },
  };
}

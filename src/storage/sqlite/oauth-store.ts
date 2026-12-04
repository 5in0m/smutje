// OAuth clients and connections on SQLite; tokens only as hashes, connections go with their account or client (ADR-052).
import type { DatabaseSync } from 'node:sqlite';
import type { OAuthClientRecord, OAuthGrantRecord, OAuthStore } from '../../domain/ports.ts';

type Row = Record<string, unknown>;

function text(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new Error(`Column ${key} is not text.`);
  return value;
}

function maybeText(row: Row, key: string): string | null {
  const value = row[key];
  return typeof value === 'string' ? value : null;
}

function toClient(row: Row): OAuthClientRecord {
  const uris: unknown = JSON.parse(text(row, 'redirect_uris'));
  if (!Array.isArray(uris) || !uris.every((uri) => typeof uri === 'string')) {
    throw new Error('Column redirect_uris is no list of text.');
  }
  return {
    id: text(row, 'id'),
    name: text(row, 'name'),
    redirectUris: uris,
    createdAt: text(row, 'created_at'),
    lastUsedAt: maybeText(row, 'last_used_at'),
  };
}

function toGrant(row: Row): OAuthGrantRecord {
  return {
    id: text(row, 'id'),
    accountId: text(row, 'account_id'),
    clientId: text(row, 'client_id'),
    clientName: text(row, 'client_name'),
    hint: text(row, 'hint'),
    accessHash: text(row, 'access_hash'),
    accessExpiresAt: text(row, 'access_expires_at'),
    refreshHash: text(row, 'refresh_hash'),
    refreshExpiresAt: text(row, 'refresh_expires_at'),
    previousRefreshHash: maybeText(row, 'previous_refresh_hash'),
    createdAt: text(row, 'created_at'),
    lastUsedAt: maybeText(row, 'last_used_at'),
  };
}

export function createOAuthStore(db: DatabaseSync): OAuthStore {
  const insertClient = db.prepare(
    `INSERT INTO oauth_clients (id, name, redirect_uris, created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const clientById = db.prepare('SELECT * FROM oauth_clients WHERE id = ?');
  const clientCount = db.prepare('SELECT COUNT(*) AS n FROM oauth_clients');
  const touchClient = db.prepare('UPDATE oauth_clients SET last_used_at = ? WHERE id = ?');
  const removeUnused = db.prepare(
    `DELETE FROM oauth_clients WHERE created_at < ?
     AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = oauth_clients.id)`,
  );
  const insertGrant = db.prepare(
    `INSERT INTO oauth_grants (id, account_id, client_id, client_name, hint,
       access_hash, access_expires_at, refresh_hash, refresh_expires_at, previous_refresh_hash,
       created_at, last_used_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const byAccess = db.prepare('SELECT * FROM oauth_grants WHERE access_hash = ?');
  const byRefresh = db.prepare('SELECT * FROM oauth_grants WHERE refresh_hash = ?');
  const byPrevious = db.prepare('SELECT * FROM oauth_grants WHERE previous_refresh_hash = ?');
  const allGrants = db.prepare('SELECT * FROM oauth_grants ORDER BY created_at, id');
  const grantsOf = db.prepare(
    'SELECT * FROM oauth_grants WHERE account_id = ? ORDER BY created_at, id',
  );
  const grantCount = db.prepare('SELECT COUNT(*) AS n FROM oauth_grants WHERE account_id = ?');
  const replace = db.prepare(
    `UPDATE oauth_grants SET access_hash = ?, access_expires_at = ?, refresh_hash = ?,
       refresh_expires_at = ?, previous_refresh_hash = ? WHERE id = ?`,
  );
  const removeGrant = db.prepare('DELETE FROM oauth_grants WHERE id = ?');
  const removeExpired = db.prepare('DELETE FROM oauth_grants WHERE refresh_expires_at < ?');
  const touchGrant = db.prepare('UPDATE oauth_grants SET last_used_at = ? WHERE id = ?');
  const find = (statement: typeof byAccess, hash: string): OAuthGrantRecord | undefined => {
    const row = statement.get(hash);
    return row === undefined ? undefined : toGrant(row);
  };

  return {
    createClient(record) {
      insertClient.run(
        record.id,
        record.name,
        JSON.stringify(record.redirectUris),
        record.createdAt,
        record.lastUsedAt,
      );
    },
    findClient(id) {
      const row = clientById.get(id);
      return row === undefined ? undefined : toClient(row);
    },
    countClients: () => Number(clientCount.get()?.['n'] ?? 0),
    touchClient(id, lastUsedAt) {
      touchClient.run(lastUsedAt, id);
    },
    deleteUnusedClients: (beforeIso) => Number(removeUnused.run(beforeIso).changes),
    createGrant(record) {
      insertGrant.run(
        record.id,
        record.accountId,
        record.clientId,
        record.clientName,
        record.hint,
        record.accessHash,
        record.accessExpiresAt,
        record.refreshHash,
        record.refreshExpiresAt,
        record.previousRefreshHash,
        record.createdAt,
        record.lastUsedAt,
      );
    },
    findGrantByAccess: (hash) => find(byAccess, hash),
    findGrantByRefresh: (hash) => find(byRefresh, hash),
    findGrantByPreviousRefresh: (hash) => find(byPrevious, hash),
    listGrants: (accountId) =>
      (accountId === null ? allGrants.all() : grantsOf.all(accountId)).map(toGrant),
    countGrants: (accountId) => Number(grantCount.get(accountId)?.['n'] ?? 0),
    replaceTokens(id, tokens) {
      replace.run(
        tokens.accessHash,
        tokens.accessExpiresAt,
        tokens.refreshHash,
        tokens.refreshExpiresAt,
        tokens.previousRefreshHash,
        id,
      );
    },
    deleteGrant: (id) => Number(removeGrant.run(id).changes) > 0,
    deleteExpiredGrants: (nowIso) => Number(removeExpired.run(nowIso).changes),
    touchGrant(id, lastUsedAt) {
      touchGrant.run(lastUsedAt, id);
    },
  };
}

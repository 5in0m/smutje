// Keys of the API on SQLite; only the hash of the secret is stored, keys go with their account (ADR-032).
import type { DatabaseSync } from 'node:sqlite';
import type { ApiKeyRecord, ApiKeyStore } from '../../domain/ports.ts';

type Row = Record<string, unknown>;

function text(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new Error(`Column ${key} is not text.`);
  return value;
}

function toKey(row: Row): ApiKeyRecord {
  const lastUsedAt = row['last_used_at'];
  const options = row['options'];
  return {
    id: text(row, 'id'),
    accountId: text(row, 'account_id'),
    name: text(row, 'name'),
    template: text(row, 'template'),
    tokenHash: text(row, 'token_hash'),
    hint: text(row, 'hint'),
    createdAt: text(row, 'created_at'),
    lastUsedAt: typeof lastUsedAt === 'string' ? lastUsedAt : null,
    options: typeof options === 'string' ? options : null,
  };
}

export function createApiKeyStore(db: DatabaseSync): ApiKeyStore {
  const insert = db.prepare(
    `INSERT INTO api_keys (id, account_id, name, template, token_hash, hint, created_at, last_used_at, options)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const all = db.prepare('SELECT * FROM api_keys ORDER BY created_at, id');
  const ofAccount = db.prepare(
    'SELECT * FROM api_keys WHERE account_id = ? ORDER BY created_at, id',
  );
  const count = db.prepare('SELECT COUNT(*) AS n FROM api_keys WHERE account_id = ?');
  const byHash = db.prepare('SELECT * FROM api_keys WHERE token_hash = ?');
  const remove = db.prepare('DELETE FROM api_keys WHERE id = ?');
  const touch = db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?');

  return {
    createKey(record) {
      insert.run(
        record.id,
        record.accountId,
        record.name,
        record.template,
        record.tokenHash,
        record.hint,
        record.createdAt,
        record.lastUsedAt,
        record.options,
      );
    },
    listKeys: (accountId) => (accountId === null ? all.all() : ofAccount.all(accountId)).map(toKey),
    countKeys: (accountId) => Number(count.get(accountId)?.['n'] ?? 0),
    findKeyByHash(tokenHash) {
      const row = byHash.get(tokenHash);
      return row === undefined ? undefined : toKey(row);
    },
    deleteKey: (id) => Number(remove.run(id).changes) > 0,
    touchKey(id, lastUsedAt) {
      touch.run(lastUsedAt, id);
    },
  };
}

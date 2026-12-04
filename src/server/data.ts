// Opens <dataDir>/smutje.db for server and commands: migrate with backup, check the data key, build stores, auth, API keys, OAuth and account management (ADR-003, ADR-004, ADR-007, ADR-029, ADR-032, ADR-052).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { AccountsDeps } from '../app/accounts.ts';
import type { ApiKeyDeps } from '../app/api-keys.ts';
import { createAuth, type Auth, type PasswordHasher } from '../app/auth.ts';
import type { AccountStore, AiUsageStore, DocumentStore, OAuthStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { createAccountStore } from '../storage/sqlite/account-store.ts';
import { createAiUsageStore } from '../storage/sqlite/ai-usage-store.ts';
import { createApiKeyStore } from '../storage/sqlite/api-key-store.ts';
import { backupBeforeMigration } from '../storage/sqlite/backup.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { createOAuthStore } from '../storage/sqlite/oauth-store.ts';
import { checkDataKey } from '../storage/sqlite/key-check.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { createPasswordHasher } from './auth/password.ts';

export interface AppData {
  db: DatabaseSync;
  documents: DocumentStore;
  accounts: AccountStore;
  aiUsage: AiUsageStore;
  auth: Auth;
  apiKeys: ApiKeyDeps;
  oauth: OAuthStore;
  accountsAdmin: AccountsDeps;
}

/** A start that must not go on; the message is meant for the operator. */
export class StartError extends Error {}

/** Today in UTC; only for backups. Calendar and connections take `todayIn` (T2). */
export const today = (): string => new Date().toISOString().slice(0, 10);

/** Today in the household's time zone as `JJJJ-MM-TT`; `now` only for tests. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
export const backupDir = (dataDir: string): string => path.join(dataDir, 'backups');

/** Stores and use cases on an open, migrated database with a checked key. */
export function createAppData(
  db: DatabaseSync,
  dataKey: Uint8Array,
  hasher: PasswordHasher,
): AppData {
  const documents = createDocumentStore(db, { cipher: createDataCipher(dataKey) });
  const accounts = createAccountStore(db);
  const now = (): string => new Date().toISOString();
  const newToken = (): string => randomBytes(32).toString('base64url');
  const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
  const auth = createAuth({
    accounts,
    documents,
    hasher,
    now,
    newId: randomUUID,
    randomBytes: (n) => new Uint8Array(randomBytes(n)),
    newToken,
    hashToken,
  });
  const apiKeys: ApiKeyDeps = {
    keys: createApiKeyStore(db),
    accounts,
    now,
    newId: randomUUID,
    newToken,
    hashToken,
  };
  const accountsAdmin: AccountsDeps = { auth, accounts, documents, keys: apiKeys.keys };
  return {
    db,
    documents,
    accounts,
    aiUsage: createAiUsageStore(db),
    auth,
    apiKeys,
    oauth: createOAuthStore(db),
    accountsAdmin,
  };
}

export function openAppData(
  config: { dataDir: string; dataKey: Uint8Array },
  options: { hasherCost?: number } = {},
): AppData {
  mkdirSync(config.dataDir, { recursive: true });
  const db = openDatabase(path.join(config.dataDir, 'smutje.db'));
  try {
    migrate(db, migrations, (from) =>
      backupBeforeMigration(db, backupDir(config.dataDir), today(), from),
    );
    if (checkDataKey(db, createDataCipher(config.dataKey)) === 'mismatch') {
      throw new StartError('SMUTJE_DATA_KEY does not match this database.');
    }
  } catch (error) {
    db.close();
    throw error;
  }
  return createAppData(db, config.dataKey, createPasswordHasher(options.hasherCost));
}

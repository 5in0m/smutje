// The numbered schema migrations of the database; never edit an existing entry, only append (ADR-003).
export const migrations: readonly string[] = [
  `CREATE TABLE documents (
     kind TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL,
     updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY (kind, id)
   ) STRICT;
   CREATE TABLE changes (
     seq INTEGER PRIMARY KEY AUTOINCREMENT, tx INTEGER NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL,
     command TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
     before TEXT, after TEXT
   ) STRICT;
   CREATE INDEX changes_by_doc ON changes (kind, id);
   CREATE INDEX changes_by_tx ON changes (tx);
   CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;`,
  // 2: accounts, sessions and failed logins (ADR-004); logins are stored in lower case.
  `CREATE TABLE accounts (
     id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE, person_id TEXT NOT NULL,
     password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('admin', 'member')), created_at TEXT NOT NULL
   ) STRICT;
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     created_at TEXT NOT NULL, last_seen_at TEXT NOT NULL, expires_at TEXT NOT NULL
   ) STRICT;
   CREATE TABLE login_attempts (login TEXT NOT NULL, at TEXT NOT NULL) STRICT;
   CREATE INDEX login_attempts_at ON login_attempts (at);`,
  // 3: AI calls and cost per calendar month in micro-dollars (ADR-029).
  `CREATE TABLE ai_usage (month TEXT PRIMARY KEY, calls INTEGER NOT NULL, cost_micro_usd INTEGER NOT NULL) STRICT;`,
  // 4: keys of the API, only as hashes; they go with their account (ADR-032).
  `CREATE TABLE api_keys (
     id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     name TEXT NOT NULL, template TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, hint TEXT NOT NULL,
     created_at TEXT NOT NULL, last_used_at TEXT
   ) STRICT;
   CREATE INDEX api_keys_account ON api_keys (account_id);`,
  // 5: OAuth clients and connections for MCP, tokens only as hashes; connections go with their account or client (ADR-052).
  `CREATE TABLE oauth_clients (
     id TEXT PRIMARY KEY, name TEXT NOT NULL, redirect_uris TEXT NOT NULL,
     created_at TEXT NOT NULL, last_used_at TEXT
   ) STRICT;
   CREATE TABLE oauth_grants (
     id TEXT PRIMARY KEY,
     account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     client_id TEXT NOT NULL REFERENCES oauth_clients (id) ON DELETE CASCADE,
     client_name TEXT NOT NULL, hint TEXT NOT NULL,
     access_hash TEXT NOT NULL UNIQUE, access_expires_at TEXT NOT NULL,
     refresh_hash TEXT NOT NULL UNIQUE, refresh_expires_at TEXT NOT NULL,
     previous_refresh_hash TEXT,
     created_at TEXT NOT NULL, last_used_at TEXT
   ) STRICT;
   CREATE INDEX oauth_grants_account ON oauth_grants (account_id);`,
  // 6: what a calendar feed key shows, as JSON; NULL for every other key (T2, ADR-023).
  `ALTER TABLE api_keys ADD COLUMN options TEXT;`,
];

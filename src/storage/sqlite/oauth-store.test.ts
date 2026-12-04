// Tests OAuth clients and connections on SQLite: create, find by hash, rotate, prune and the cascade with account and client (ADR-052).
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, it } from 'vitest';
import type {
  Account,
  OAuthClientRecord,
  OAuthGrantRecord,
  OAuthStore,
} from '../../domain/ports.ts';
import { createAccountStore } from './account-store.ts';
import { migrate, openDatabase } from './database.ts';
import { migrations } from './migrations.ts';
import { createOAuthStore } from './oauth-store.ts';

const T0 = '2026-11-25T10:00:00.000Z';
const account = (n: number): Account => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  login: `crew${String(n)}`,
  personId: `00000000-0000-4000-8000-00000000001${String(n)}`,
  passwordHash: 'scrypt$1024$8$1$c2FsdA$aGFzaA',
  role: 'member',
  createdAt: T0,
});
const client = (n: number, createdAt = T0): OAuthClientRecord => ({
  id: `smc_client${String(n)}`,
  name: `Assistent ${String(n)}`,
  redirectUris: ['https://claude.ai/api/mcp/auth_callback', 'http://localhost/callback'],
  createdAt,
  lastUsedAt: null,
});
const grant = (
  n: number,
  accountId: string,
  clientId: string,
  createdAt = T0,
): OAuthGrantRecord => ({
  id: `00000000-0000-4000-8000-00000000020${String(n)}`,
  accountId,
  clientId,
  clientName: 'Assistent',
  hint: 'smo_abcd…',
  accessHash: `access-${String(n)}`,
  accessExpiresAt: '2026-11-25T11:00:00.000Z',
  refreshHash: `refresh-${String(n)}`,
  refreshExpiresAt: '2026-12-25T10:00:00.000Z',
  previousRefreshHash: null,
  createdAt,
  lastUsedAt: null,
});

let db: DatabaseSync;
let store: OAuthStore;
const first = account(1);
const second = account(2);

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  const accounts = createAccountStore(db);
  accounts.createAccount(first);
  accounts.createAccount(second);
  store = createOAuthStore(db);
});

it('creates, finds, counts and touches clients', () => {
  store.createClient(client(1));
  expect(store.findClient('smc_client1')).toEqual(client(1));
  expect(store.findClient('smc_nichts')).toBeUndefined();
  expect(store.countClients()).toBe(1);
  store.touchClient('smc_client1', '2026-11-26T10:00:00.000Z');
  expect(store.findClient('smc_client1')?.lastUsedAt).toBe('2026-11-26T10:00:00.000Z');
});

it('deletes only old clients without a connection', () => {
  store.createClient(client(1, '2026-11-20T10:00:00.000Z'));
  store.createClient(client(2, '2026-11-20T10:00:00.000Z'));
  store.createClient(client(3, T0));
  store.createGrant(grant(1, first.id, 'smc_client2'));
  expect(store.deleteUnusedClients('2026-11-24T10:00:00.000Z')).toBe(1);
  expect(store.findClient('smc_client1')).toBeUndefined();
  expect(store.countClients()).toBe(2);
});

it('finds connections by access, refresh and previous refresh hash, lists and counts', () => {
  store.createClient(client(1));
  const late = grant(1, first.id, 'smc_client1', '2026-11-25T12:00:00.000Z');
  const early = grant(2, first.id, 'smc_client1');
  const other = grant(3, second.id, 'smc_client1', '2026-11-25T11:00:00.000Z');
  store.createGrant(late);
  store.createGrant(early);
  store.createGrant(other);
  expect(store.findGrantByAccess('access-1')).toEqual(late);
  expect(store.findGrantByRefresh('refresh-2')).toEqual(early);
  expect(store.findGrantByAccess('refresh-1')).toBeUndefined();
  expect(store.countGrants(first.id)).toBe(2);
  expect(store.listGrants(first.id)).toEqual([early, late]);
  expect(store.listGrants(null)).toEqual([early, other, late]);
});

it('replaces the tokens and keeps the previous refresh hash', () => {
  store.createClient(client(1));
  store.createGrant(grant(1, first.id, 'smc_client1'));
  const tokens = {
    accessHash: 'access-neu',
    accessExpiresAt: '2026-11-25T12:00:00.000Z',
    refreshHash: 'refresh-neu',
    refreshExpiresAt: '2026-12-26T10:00:00.000Z',
    previousRefreshHash: 'refresh-1',
  };
  store.replaceTokens(grant(1, '', '').id, tokens);
  expect(store.findGrantByAccess('access-1')).toBeUndefined();
  expect(store.findGrantByRefresh('refresh-neu')).toMatchObject(tokens);
  expect(store.findGrantByPreviousRefresh('refresh-1')?.id).toBe(grant(1, '', '').id);
});

it('deletes a connection, expired ones, and notes the last use', () => {
  store.createClient(client(1));
  store.createGrant(grant(1, first.id, 'smc_client1'));
  store.createGrant({ ...grant(2, first.id, 'smc_client1'), refreshExpiresAt: T0 });
  store.touchGrant(grant(1, '', '').id, '2026-11-25T10:30:00.000Z');
  expect(store.findGrantByAccess('access-1')?.lastUsedAt).toBe('2026-11-25T10:30:00.000Z');
  expect(store.deleteExpiredGrants('2026-11-25T10:00:01.000Z')).toBe(1);
  expect(store.deleteGrant(grant(1, '', '').id)).toBe(true);
  expect(store.deleteGrant(grant(1, '', '').id)).toBe(false);
  expect(store.countGrants(first.id)).toBe(0);
});

it('drops the connections with their account or client', () => {
  store.createClient(client(1));
  store.createClient(client(2));
  store.createGrant(grant(1, first.id, 'smc_client1'));
  store.createGrant(grant(2, second.id, 'smc_client2'));
  db.prepare('DELETE FROM accounts WHERE id = ?').run(first.id);
  db.prepare('DELETE FROM oauth_clients WHERE id = ?').run('smc_client2');
  expect(store.listGrants(null)).toEqual([]);
});

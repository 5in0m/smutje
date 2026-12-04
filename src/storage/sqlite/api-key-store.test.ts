// Tests the keys of the API on SQLite: create, find, count, list, touch, delete and the cascade with the account (ADR-032).
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, it } from 'vitest';
import type { Account, ApiKeyRecord, ApiKeyStore } from '../../domain/ports.ts';
import { createAccountStore } from './account-store.ts';
import { createApiKeyStore } from './api-key-store.ts';
import { migrate, openDatabase } from './database.ts';
import { migrations } from './migrations.ts';

const account = (n: number): Account => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  login: `crew${String(n)}`,
  personId: `00000000-0000-4000-8000-00000000001${String(n)}`,
  passwordHash: 'scrypt$1024$8$1$c2FsdA$aGFzaA',
  role: 'member',
  createdAt: '2026-11-19T10:00:00.000Z',
});
const key = (n: number, accountId: string, createdAt: string): ApiKeyRecord => ({
  id: `00000000-0000-4000-8000-00000000010${String(n)}`,
  accountId,
  name: `Kurzbefehl ${String(n)}`,
  template: 'shortcut-import',
  tokenHash: `hash-${String(n)}`,
  hint: 'smk_abcd…',
  createdAt,
  lastUsedAt: null,
  options: null,
});

let db: DatabaseSync;
let store: ApiKeyStore;
const first = account(1);
const second = account(2);

beforeEach(() => {
  db = openDatabase(':memory:');
  migrate(db, migrations);
  const accounts = createAccountStore(db);
  accounts.createAccount(first);
  accounts.createAccount(second);
  store = createApiKeyStore(db);
});

it('creates, finds by hash, counts and lists in order of creation', () => {
  const late = key(1, first.id, '2026-11-20T10:00:00.000Z');
  const early = key(2, first.id, '2026-11-19T10:00:00.000Z');
  const other = key(3, second.id, '2026-11-19T11:00:00.000Z');
  store.createKey(late);
  store.createKey(early);
  store.createKey(other);
  expect(store.findKeyByHash('hash-1')).toEqual(late);
  expect(store.findKeyByHash('unbekannt')).toBeUndefined();
  expect(store.countKeys(first.id)).toBe(2);
  expect(store.countKeys(second.id)).toBe(1);
  expect(store.listKeys(first.id)).toEqual([early, late]);
  expect(store.listKeys(null)).toEqual([early, other, late]);
});

it('keeps the options of a calendar feed key', () => {
  const feed = {
    ...key(4, first.id, '2026-11-19T10:00:00.000Z'),
    template: 'calendar-feed',
    options: '{"categories":["meals"],"details":"title","cookAlarm":false}',
  };
  store.createKey(feed);
  expect(store.findKeyByHash('hash-4')).toEqual(feed);
});

it('notes the last use', () => {
  store.createKey(key(1, first.id, '2026-11-19T10:00:00.000Z'));
  store.touchKey(key(1, first.id, '').id, '2026-11-21T10:00:00.000Z');
  expect(store.findKeyByHash('hash-1')?.lastUsedAt).toBe('2026-11-21T10:00:00.000Z');
});

it('deletes a key and says whether there was one', () => {
  const record = key(1, first.id, '2026-11-19T10:00:00.000Z');
  store.createKey(record);
  expect(store.deleteKey(record.id)).toBe(true);
  expect(store.deleteKey(record.id)).toBe(false);
  expect(store.findKeyByHash('hash-1')).toBeUndefined();
});

it('refuses a second key with the same hash', () => {
  store.createKey(key(1, first.id, '2026-11-19T10:00:00.000Z'));
  expect(() => {
    store.createKey({ ...key(2, first.id, '2026-11-19T10:00:00.000Z'), tokenHash: 'hash-1' });
  }).toThrow(/UNIQUE/);
});

it('drops the keys when the account is deleted', () => {
  store.createKey(key(1, first.id, '2026-11-19T10:00:00.000Z'));
  store.createKey(key(2, second.id, '2026-11-19T10:00:00.000Z'));
  db.prepare('DELETE FROM accounts WHERE id = ?').run(first.id);
  expect(store.findKeyByHash('hash-1')).toBeUndefined();
  expect(store.countKeys(first.id)).toBe(0);
  expect(store.listKeys(null)).toHaveLength(1);
});

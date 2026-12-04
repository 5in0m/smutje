// Tests creating, listing, revoking and resolving API keys (ADR-032); fixed time, counted ids and tokens, in-memory database.
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiKeyView } from '../domain/contract/keys.ts';
import type { Account, ApiKeyStore } from '../domain/ports.ts';
import { createAccountStore } from '../storage/sqlite/account-store.ts';
import { createApiKeyStore } from '../storage/sqlite/api-key-store.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import {
  createApiKey,
  listApiKeys,
  resolveApiKey,
  revokeApiKey,
  type ApiKeyDeps,
} from './api-keys.ts';

const T0 = '2026-11-19T10:00:00.000Z';
const MINUTE = 60_000;
const at = (ms: number): string => new Date(Date.parse(T0) + ms).toISOString();

const account = (n: number, role: Account['role']): Account => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  login: `crew${String(n)}`,
  personId: `00000000-0000-4000-8000-00000000001${String(n)}`,
  passwordHash: 'fake',
  role,
  createdAt: T0,
});
const admin = account(1, 'admin');
const member = account(2, 'member');
const asAdmin = { accountId: admin.id, role: admin.role };
const asMember = { accountId: member.id, role: member.role };

let deps: ApiKeyDeps;
let touches: number;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const accounts = createAccountStore(db);
  accounts.createAccount(admin);
  accounts.createAccount(member);
  const store = createApiKeyStore(db);
  touches = 0;
  const keys: ApiKeyStore = {
    ...store,
    touchKey(id, lastUsedAt) {
      touches += 1;
      store.touchKey(id, lastUsedAt);
    },
  };
  let counter = 0;
  deps = {
    keys,
    accounts,
    now: () => T0,
    newId: () => {
      counter += 1;
      return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
    },
    newToken: () => `${'t'.repeat(39)}${String(counter).padStart(4, '0')}`,
    hashToken: (token) => createHash('sha256').update(token).digest('hex'),
  };
});

function create(
  accountId: string,
  name = 'Kurzbefehl',
): { id: string; secret: string; key: ApiKeyView } {
  const result = createApiKey(deps, accountId, { name, template: 'shortcut-import' });
  if (!result.ok) throw new Error(JSON.stringify(result.findings));
  return { id: result.key.id, secret: result.secret, key: result.key };
}

describe('createApiKey', () => {
  it('returns the secret once and stores only its hash and hint', () => {
    const result = createApiKey(deps, member.id, {
      name: '  iPhone  ',
      template: 'shortcut-import',
    });
    expect(result).toMatchObject({
      ok: true,
      key: { name: 'iPhone', template: 'shortcut-import', lastUsedAt: null, createdAt: T0 },
    });
    if (!result.ok) return;
    expect(result.secret).toMatch(/^smk_[A-Za-z0-9_-]{43}$/);
    expect(result.key.hint).toBe(`${result.secret.slice(0, 8)}…`);
    expect(JSON.stringify(deps.keys.listKeys(null))).not.toContain(result.secret);
  });

  it('reports a bad name and an unknown template', () => {
    const result = createApiKey(deps, member.id, { name: ' ', template: 'alles' });
    expect(result).toEqual({
      ok: false,
      findings: [
        { level: 'error', path: 'name', code: 'length', params: { min: 1, max: 60 } },
        { level: 'error', path: 'template', code: 'unknown-template' },
      ],
    });
    expect(
      createApiKey(deps, member.id, { name: 'a'.repeat(61), template: 'shortcut-import' }),
    ).toMatchObject({ ok: false, findings: [{ path: 'name' }] });
    expect(create(member.id, 'a'.repeat(60)).secret).toMatch(/^smk_/);
  });

  it('needs options for calendar-feed and refuses them for every other template', () => {
    const options = { categories: ['meals', 'shopping'], details: 'ingredients', cookAlarm: true };
    expect(createApiKey(deps, member.id, { name: 'Abo', template: 'calendar-feed' })).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'options', code: 'required' }],
    });
    expect(
      createApiKey(deps, member.id, { name: 'K', template: 'shortcut-import', options }),
    ).toEqual({ ok: false, findings: [{ level: 'error', path: 'options', code: 'not-allowed' }] });
    expect(
      createApiKey(deps, member.id, {
        name: 'Abo',
        template: 'calendar-feed',
        options: { ...options, categories: ['meals', 'meals'] },
      }),
    ).toMatchObject({ ok: false, findings: [{ path: 'options.categories' }] });
    const result = createApiKey(deps, member.id, {
      name: 'Abo',
      template: 'calendar-feed',
      options,
    });
    expect(result).toMatchObject({ ok: true, key: { template: 'calendar-feed', options } });
    if (!result.ok) return;
    expect(listApiKeys(deps, asMember)[0]?.options).toEqual(options);
    expect(resolveApiKey(deps, result.secret, T0)).toMatchObject({ ok: true, options });
  });

  it('refuses the 21st key of an account', () => {
    for (let n = 0; n < 20; n += 1) create(member.id);
    expect(createApiKey(deps, member.id, { name: 'x', template: 'shortcut-import' })).toEqual({
      ok: false,
      findings: [{ level: 'error', path: '', code: 'too-many-keys', params: { max: 20 } }],
    });
    expect(create(admin.id).secret).toMatch(/^smk_/);
  });
});

describe('listApiKeys and revokeApiKey', () => {
  it('lists the own keys for a member and every key with login for an admin', () => {
    create(admin.id, 'Admin');
    create(member.id, 'Mitglied');
    expect(listApiKeys(deps, asMember).map((k) => [k.name, k.login])).toEqual([
      ['Mitglied', undefined],
    ]);
    expect(listApiKeys(deps, asAdmin).map((k) => [k.name, k.login])).toEqual([
      ['Admin', 'crew1'],
      ['Mitglied', 'crew2'],
    ]);
  });

  it('lets a member revoke only own keys and an admin any key', () => {
    const foreign = create(admin.id);
    const own = create(member.id);
    expect(revokeApiKey(deps, asMember, foreign.id)).toEqual({ ok: false, reason: 'not-found' });
    expect(deps.keys.countKeys(admin.id)).toBe(1);
    expect(revokeApiKey(deps, asMember, own.id)).toEqual({ ok: true });
    expect(revokeApiKey(deps, asMember, own.id)).toEqual({ ok: false, reason: 'not-found' });
    const another = create(member.id);
    expect(revokeApiKey(deps, asAdmin, another.id)).toEqual({ ok: true });
    expect(revokeApiKey(deps, asAdmin, foreign.id)).toEqual({ ok: true });
    expect(deps.keys.listKeys(null)).toEqual([]);
  });
});

describe('resolveApiKey', () => {
  it('gives the account and template of a known key', () => {
    const { secret, key } = create(member.id);
    expect(resolveApiKey(deps, secret, T0)).toEqual({
      ok: true,
      accountId: member.id,
      personId: member.personId,
      role: 'member',
      template: 'shortcut-import',
      keyId: key.id,
      keyName: key.name,
      hint: key.hint,
    });
  });

  it('writes the last use at most once an hour', () => {
    const { secret } = create(member.id);
    resolveApiKey(deps, secret, T0);
    resolveApiKey(deps, secret, at(59 * MINUTE));
    expect(touches).toBe(1);
    expect(deps.keys.listKeys(member.id)[0]?.lastUsedAt).toBe(T0);
    resolveApiKey(deps, secret, at(60 * MINUTE));
    expect(touches).toBe(2);
  });

  it('counts unknown keys and locks after 50 in 15 minutes', () => {
    const { secret } = create(member.id);
    const unknown = `smk_${'u'.repeat(43)}`;
    for (let n = 0; n < 49; n += 1) {
      expect(resolveApiKey(deps, unknown, at(n * 1000))).toEqual({ ok: false, reason: 'unknown' });
    }
    expect(deps.accounts.countFailedLogins('api-key', T0)).toBe(49);
    expect(resolveApiKey(deps, secret, at(49_000))).toMatchObject({ ok: true });
    expect(resolveApiKey(deps, unknown, at(49_000))).toEqual({ ok: false, reason: 'unknown' });
    expect(resolveApiKey(deps, secret, at(50_000))).toEqual({
      ok: false,
      reason: 'locked',
      retryAfterSeconds: 15 * 60 - 50,
    });
    expect(resolveApiKey(deps, secret, at(15 * MINUTE + 1000))).toMatchObject({ ok: true });
  });
});

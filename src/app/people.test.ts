// Tests the people of the household: list with accounts, create, rename and undo, no delete with an account (ADR-004).
import { beforeEach, describe, expect, it } from 'vitest';
import type { AccountStore, DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { createAccountStore } from '../storage/sqlite/account-store.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { CommandContext } from './context.ts';
import { seedFoods } from './foods.ts';
import {
  createPerson,
  deletePerson,
  getPerson,
  listPeople,
  renamePerson,
  updatePreferences,
} from './people.ts';
import { undoTx } from './undo.ts';

const T0 = '2026-11-19T10:00:00.000Z';
const ACCOUNT = '00000000-0000-4000-8000-0000000000a1';

let store: DocumentStore;
let accounts: AccountStore;
let ctx: CommandContext;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  accounts = createAccountStore(db);
  let ids = 0;
  ctx = {
    by: ACCOUNT,
    now: T0,
    newId: () => `00000000-0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`,
  };
});

function create(name: string): { id: string; version: number; tx: number } {
  const result = createPerson(store, ctx, { name });
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

describe('people', () => {
  it('creates a person with defaults and lists people by name', () => {
    const lotte = create(' Lotte ');
    const anton = create('Anton');
    expect(store.get('person', lotte.id)?.data).toEqual({
      id: lotte.id,
      name: 'Lotte',
      diet: 'all',
      dislikes: [],
      intolerances: [],
      favorites: [],
    });
    expect(listPeople(store, accounts)).toEqual({
      people: [
        { id: anton.id, name: 'Anton', accountId: null, version: 1 },
        { id: lotte.id, name: 'Lotte', accountId: null, version: 1 },
      ],
    });
  });

  it('refuses an empty or too long name', () => {
    expect(createPerson(store, ctx, { name: ' ' })).toMatchObject({ ok: false, reason: 'invalid' });
    expect(createPerson(store, ctx, { name: 'x'.repeat(61) })).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
  });

  it('renames and undoes the rename and the creation', () => {
    const lotte = create('Lotte');
    const renamed = renamePerson(store, ctx, lotte.id, { name: 'Charlotte', version: 1 });
    if (!renamed.ok) throw new Error(renamed.reason);
    expect(listPeople(store, accounts).people[0]?.name).toBe('Charlotte');
    expect(renamePerson(store, ctx, lotte.id, { name: 'X', version: 1 })).toMatchObject({
      reason: 'conflict',
      actualVersion: 2,
    });
    expect(undoTx(store, ctx, renamed.value.tx).ok).toBe(true);
    expect(listPeople(store, accounts).people[0]?.name).toBe('Lotte');
    expect(undoTx(store, ctx, lotte.tx)).toMatchObject({ ok: false, reason: 'conflict' });
  });

  it('deletes a person without account and undoes it', () => {
    const lotte = create('Lotte');
    const deleted = deletePerson(store, accounts, ctx, lotte.id, 1);
    if (!deleted.ok) throw new Error(deleted.reason);
    expect(listPeople(store, accounts).people).toEqual([]);
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(listPeople(store, accounts).people.map((p) => p.name)).toEqual(['Lotte']);
  });

  it('refuses to delete a person with an account and names the account in the list', () => {
    const crew = create('Crew');
    accounts.createAccount({
      id: ACCOUNT,
      login: 'crew',
      personId: crew.id,
      passwordHash: 'x',
      role: 'admin',
      createdAt: T0,
    });
    expect(deletePerson(store, accounts, ctx, crew.id, 1)).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: '', code: 'has-account' }],
    });
    expect(listPeople(store, accounts).people[0]?.accountId).toBe(ACCOUNT);
  });

  it('knows no unknown person', () => {
    const unknown = '00000000-0000-4000-8000-000000000099';
    expect(renamePerson(store, ctx, unknown, { name: 'X', version: 1 })).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(deletePerson(store, accounts, ctx, unknown, 1)).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });
});

describe('preferences', () => {
  beforeEach(() => {
    seedFoods(
      store,
      ctx,
      foodCatalog.filter((food) => ['haselnuss', 'spargel'].includes(food.id)),
    );
  });

  it('saves diet, dislikes and intolerances, keeps the name, and undoes it', () => {
    const lotte = create('Lotte');
    const result = updatePreferences(store, ctx, lotte.id, {
      version: 1,
      diet: 'vegetarian',
      dislikes: ['spargel', 'spargel'],
      intolerances: ['haselnuss'],
    });
    expect(result).toMatchObject({ ok: true, value: { version: 2 } });
    expect(getPerson(store, lotte.id)).toEqual({
      person: {
        id: lotte.id,
        name: 'Lotte',
        diet: 'vegetarian',
        dislikes: ['spargel'],
        intolerances: ['haselnuss'],
        favorites: [],
      },
      version: 2,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(getPerson(store, lotte.id)?.person).toMatchObject({ diet: 'all', intolerances: [] });
  });

  it('names a food that does not exist and writes nothing', () => {
    const lotte = create('Lotte');
    const input = { version: 1, diet: 'all' as const, dislikes: [], intolerances: ['einhorn'] };
    expect(updatePreferences(store, ctx, lotte.id, input)).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'intolerances.0', code: 'unknown-food' }],
    });
    expect(getPerson(store, lotte.id)?.version).toBe(1);
  });

  it('saves avoided groups, merges duplicates and keeps them when a request has none (M10)', () => {
    const lotte = create('Lotte');
    const base = { diet: 'all' as const, dislikes: [], intolerances: [] };
    const saved = updatePreferences(store, ctx, lotte.id, {
      ...base,
      version: 1,
      avoidGroups: [
        { group: 'schalenfruechte', except: ['haselnuss'] },
        { group: 'birke', except: [] },
        { group: 'schalenfruechte', except: [] },
      ],
    });
    expect(saved).toMatchObject({ ok: true, value: { version: 2 } });
    expect(getPerson(store, lotte.id)?.person.avoidGroups).toEqual([
      { group: 'schalenfruechte', except: ['haselnuss'] },
      { group: 'birke', except: [] },
    ]);
    // An old app sends no avoidGroups: the stored value stays.
    expect(updatePreferences(store, ctx, lotte.id, { ...base, version: 2 }).ok).toBe(true);
    expect(getPerson(store, lotte.id)?.person.avoidGroups).toHaveLength(2);
  });

  it('saves sex and activity, keeps them without a value and removes them with null (M13)', () => {
    const lotte = create('Lotte');
    const base = { diet: 'all' as const, dislikes: [], intolerances: [] };
    updatePreferences(store, ctx, lotte.id, { ...base, version: 1, sex: 'f', activity: 'high' });
    expect(getPerson(store, lotte.id)?.person).toMatchObject({ sex: 'f', activity: 'high' });
    updatePreferences(store, ctx, lotte.id, { ...base, version: 2 });
    expect(getPerson(store, lotte.id)?.person).toMatchObject({ sex: 'f', activity: 'high' });
    const removed = updatePreferences(store, ctx, lotte.id, {
      ...base,
      version: 3,
      sex: null,
      activity: null,
    });
    expect(removed.ok).toBe(true);
    const person = getPerson(store, lotte.id)?.person;
    expect(person).not.toHaveProperty('sex');
    expect(person).not.toHaveProperty('activity');
  });

  it('names an unknown exception of a group and writes nothing (M10)', () => {
    const lotte = create('Lotte');
    const result = updatePreferences(store, ctx, lotte.id, {
      version: 1,
      diet: 'all',
      dislikes: [],
      intolerances: [],
      avoidGroups: [{ group: 'schalenfruechte', except: ['einhorn'] }],
    });
    expect(result).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'avoidGroups.0.except.0', code: 'unknown-food' }],
    });
  });

  it('gives a conflict on a wrong version and not-found for an unknown person', () => {
    const lotte = create('Lotte');
    const input = { version: 3, diet: 'vegan' as const, dislikes: [], intolerances: [] };
    expect(updatePreferences(store, ctx, lotte.id, input)).toMatchObject({ reason: 'conflict' });
    const unknown = '00000000-0000-4000-8000-000000000099';
    expect(updatePreferences(store, ctx, unknown, input)).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(getPerson(store, unknown)).toBeUndefined();
  });
});

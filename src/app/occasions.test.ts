// Tests the use cases of special days on an in-memory store: create, update, delete, unknown kind, undo, birthday at the person, snapshot (T3, ADR-024).
import { beforeEach, describe, expect, it } from 'vitest';
import { planSnapshotResponse } from '../domain/contract/plan.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import {
  createOccasion,
  deleteOccasion,
  getOccasion,
  listBirthdays,
  listOccasions,
  setBirthday,
  updateOccasion,
} from './occasions.ts';
import { createPerson, getPerson } from './people.ts';
import { planSnapshot } from './snapshot.ts';
import { undoTx } from './undo.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const party = {
  title: 'Mitbringparty',
  typeId: 'mitbringparty',
  date: '2026-12-12',
  repeat: 'once',
  guests: 12,
};

let store: DocumentStore;
let ctx: CommandContext;
let n: number;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  n = 0;
  ctx = { by: ID(900), now: '2026-12-02T10:00:00.000Z', newId: () => ID((n += 1)) };
});

describe('occasions', () => {
  it('creates, updates and deletes, each undoable', () => {
    const created = createOccasion(store, ctx, { ...party, id: ID(77) });
    expect(created).toMatchObject({ ok: true, value: { id: ID(1), version: 1 } });
    expect(getOccasion(store, ID(1))?.occasion).toEqual({ ...party, id: ID(1) });

    const updated = updateOccasion(store, ctx, ID(1), 1, { ...party, title: 'Salatabend' });
    if (!updated.ok) throw new Error('update');
    expect(getOccasion(store, ID(1))?.occasion.title).toBe('Salatabend');
    expect(undoTx(store, ctx, updated.value.tx).ok).toBe(true);
    expect(getOccasion(store, ID(1))?.occasion.title).toBe('Mitbringparty');

    const deleted = deleteOccasion(store, ctx, ID(1), 3);
    if (!deleted.ok) throw new Error('delete');
    expect(listOccasions(store).occasions).toHaveLength(0);
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(listOccasions(store).occasions).toHaveLength(1);
  });

  it('undoes a create', () => {
    const created = createOccasion(store, ctx, party);
    if (!created.ok) throw new Error('create');
    expect(undoTx(store, ctx, created.value.tx).ok).toBe(true);
    expect(listOccasions(store).occasions).toHaveLength(0);
  });

  it('refuses an unknown kind and an end before the day', () => {
    expect(createOccasion(store, ctx, { ...party, typeId: 'gibt-es-nicht' })).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'typeId', code: 'unknown-type' }],
    });
    expect(createOccasion(store, ctx, { ...party, endDate: '2026-12-11' })).toMatchObject({
      ok: false,
      findings: [expect.objectContaining({ path: 'endDate', code: 'occasion-end' })],
    });
  });

  it('answers not-found and conflict', () => {
    expect(updateOccasion(store, ctx, ID(5), 1, party)).toEqual({ ok: false, reason: 'not-found' });
    createOccasion(store, ctx, party);
    expect(updateOccasion(store, ctx, ID(1), 7, party)).toMatchObject({
      ok: false,
      reason: 'conflict',
    });
  });
});

describe('person.set-birthday', () => {
  it('sets, removes and undoes the birthday; the snapshot carries it', () => {
    const person = createPerson(store, ctx, { name: 'Erika' });
    if (!person.ok) throw new Error('person');
    const id = person.value.id;
    const set = setBirthday(store, ctx, id, {
      birthday: { month: 5, day: 3, year: 1986 },
      version: 1,
    });
    if (!set.ok) throw new Error('set');
    expect(getPerson(store, id)?.person.birthday).toEqual({ month: 5, day: 3, year: 1986 });
    expect(listBirthdays(store)).toEqual([
      { personId: id, name: 'Erika', birthday: { month: 5, day: 3, year: 1986 } },
    ]);
    const snapshot = planSnapshotResponse.parse(planSnapshot(store, '2026-12-02'));
    expect(snapshot.birthdays).toHaveLength(1);

    const removed = setBirthday(store, ctx, id, { birthday: null, version: 2 });
    if (!removed.ok) throw new Error('remove');
    expect(getPerson(store, id)?.person.birthday).toBeUndefined();
    expect(undoTx(store, ctx, removed.value.tx).ok).toBe(true);
    expect(getPerson(store, id)?.person.birthday?.day).toBe(3);
  });

  it('undoes setting a birthday', () => {
    const person = createPerson(store, ctx, { name: 'Erika' });
    if (!person.ok) throw new Error('person');
    const set = setBirthday(store, ctx, person.value.id, {
      birthday: { month: 5, day: 3 },
      version: 1,
    });
    if (!set.ok) throw new Error('set');
    expect(undoTx(store, ctx, set.value.tx).ok).toBe(true);
    expect(listBirthdays(store)).toEqual([]);
  });

  it('refuses a day the month does not have', () => {
    const person = createPerson(store, ctx, { name: 'Max' });
    if (!person.ok) throw new Error('person');
    expect(
      setBirthday(store, ctx, person.value.id, { birthday: { month: 2, day: 30 }, version: 1 }),
    ).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [expect.objectContaining({ path: 'birthday', code: 'birthday' })],
    });
  });

  it('puts the own occasions into the plan snapshot', () => {
    createOccasion(store, ctx, party);
    const snapshot = planSnapshotResponse.parse(planSnapshot(store, '2026-12-02'));
    expect(snapshot.occasions.map((o) => o.occasion.title)).toEqual(['Mitbringparty']);
  });
});

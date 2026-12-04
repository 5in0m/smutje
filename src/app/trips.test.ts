// Tests the shopping trip use cases on an in-memory store: create, update, skip, not-an-occurrence, delete, limit, undo, snapshot (T1, ADR-007).
import { beforeEach, describe, expect, it } from 'vitest';
import { planSnapshotResponse } from '../domain/contract/plan.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { planSnapshot } from './snapshot.ts';
import { createTrip, deleteTrip, getTrip, listTrips, skipTrip, updateTrip } from './trips.ts';
import { undoTx } from './undo.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const saturday = { date: '2026-11-28', time: '10:00', minutes: 60, repeatWeekly: true };

let store: DocumentStore;
let ctx: CommandContext;
let n: number;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  n = 0;
  ctx = { by: ID(900), now: '2026-11-23T10:00:00.000Z', newId: () => ID((n += 1)) };
});

describe('createTrip', () => {
  it('creates version 1 and ignores a sent id', () => {
    expect(createTrip(store, ctx, { ...saturday, id: ID(77) })).toMatchObject({
      ok: true,
      value: { id: ID(1), version: 1 },
    });
    expect(getTrip(store, ID(1))).toEqual({ trip: { ...saturday, id: ID(1) }, version: 1 });
  });

  it('refuses until before the first date', () => {
    expect(createTrip(store, ctx, { ...saturday, until: '2026-11-21' })).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [expect.objectContaining({ path: 'until', code: 'trip-until' })],
    });
  });

  it('refuses more than 200 trips', () => {
    for (let i = 0; i < 200; i += 1) createTrip(store, ctx, saturday);
    expect(createTrip(store, ctx, saturday)).toMatchObject({
      ok: false,
      findings: [{ code: 'too-many-trips' }],
    });
  });
});

describe('updateTrip and skipTrip', () => {
  it('changes the time and keeps skipped dates', () => {
    createTrip(store, ctx, saturday);
    expect(skipTrip(store, ctx, ID(1), 1, '2026-12-05')).toMatchObject({
      ok: true,
      value: { version: 2 },
    });
    expect(updateTrip(store, ctx, ID(1), 2, { ...saturday, time: '09:00' })).toMatchObject({
      ok: true,
      value: { version: 3 },
    });
    expect(getTrip(store, ID(1))?.trip).toEqual({
      ...saturday,
      id: ID(1),
      time: '09:00',
      skip: ['2026-12-05'],
    });
  });

  it('refuses a date that is no trip date', () => {
    createTrip(store, ctx, saturday);
    expect(skipTrip(store, ctx, ID(1), 1, '2026-12-06')).toMatchObject({
      ok: false,
      findings: [{ path: 'date', code: 'not-an-occurrence' }],
    });
    expect(skipTrip(store, ctx, ID(2), 1, '2026-12-05')).toEqual({
      ok: false,
      reason: 'not-found',
    });
  });

  it('answers a conflict for an old version', () => {
    createTrip(store, ctx, saturday);
    skipTrip(store, ctx, ID(1), 1, '2026-12-05');
    expect(updateTrip(store, ctx, ID(1), 1, saturday)).toMatchObject({
      ok: false,
      reason: 'conflict',
    });
  });

  it('undoes a skip and a delete', () => {
    createTrip(store, ctx, saturday);
    const skipped = skipTrip(store, ctx, ID(1), 1, '2026-12-05');
    if (!skipped.ok) throw new Error('skip');
    expect(undoTx(store, ctx, skipped.value.tx).ok).toBe(true);
    expect(getTrip(store, ID(1))?.trip.skip).toBeUndefined();
    const deleted = deleteTrip(store, ctx, ID(1), 3);
    if (!deleted.ok) throw new Error('delete');
    expect(listTrips(store).trips).toEqual([]);
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(listTrips(store).trips).toHaveLength(1);
  });
});

describe('planSnapshot', () => {
  it('carries the trips', () => {
    createTrip(store, ctx, saturday);
    const snapshot = planSnapshotResponse.parse(planSnapshot(store, '2026-11-23'));
    expect(snapshot.trips).toEqual([{ trip: { ...saturday, id: ID(1) }, version: 1 }]);
  });
});

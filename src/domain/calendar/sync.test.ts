// Tests of the two-way sync plan: every rule once, the limit of writes per run (T6, ADR-040).
import { describe, expect, it } from 'vitest';
import type { IcsEvent } from './ical-write.ts';
import {
  eventHash,
  foreignKey,
  MAX_WRITES,
  planSync,
  recordOf,
  type RemoteEvent,
  type SyncRecord,
} from './sync.ts';

const event = (key: string, date: string, extra: Partial<IcsEvent> = {}): IcsEvent => ({
  key,
  kind: 'meal',
  id: key,
  date,
  time: '18:00',
  minutes: 30,
  summary: `Abendessen: ${key}`,
  description: 'Aus Smutje',
  ...extra,
});
const remoteOf = (r: SyncRecord, extra: Partial<RemoteEvent> = {}): RemoteEvent => ({
  remoteId: r.remoteId,
  etag: r.etag,
  key: r.key,
  start: { date: r.date, ...(r.time === undefined ? {} : { time: r.time }) },
  ...(r.minutes === undefined ? {} : { minutes: r.minutes }),
  summary: r.summary,
  deleted: false,
  ...extra,
});
const base = {
  remote: [] as RemoteEvent[],
  records: [] as SyncRecord[],
  pending: new Set<string>(),
  seenForeign: new Set<string>(),
  windowStart: '2026-11-01',
};

describe('planSync', () => {
  const a = event('meal-a', '2026-12-10');
  const recA = recordOf(a, 'r-a', 'e1');

  it('creates an own event without a record, and nothing when all is written', () => {
    expect(planSync({ ...base, local: [a] }).create).toEqual([a]);
    const again = planSync({ ...base, local: [a], records: [recA] });
    expect([again.create, again.update, again.remove, again.changes]).toEqual([[], [], [], []]);
  });

  it('updates a locally changed event', () => {
    const changed = { ...a, summary: 'Abendessen: Suppe' };
    expect(planSync({ ...base, local: [changed], records: [recA] }).update).toEqual([
      { remoteId: 'r-a', event: changed },
    ]);
  });

  it('a move outside becomes a change and the key is not written in this run', () => {
    const changed = { ...a, summary: 'Abendessen: Suppe' };
    const remote = remoteOf(recA, { etag: 'e2', start: { date: '2026-12-11', time: '19:00' } });
    const plan = planSync({ ...base, local: [changed], records: [recA], remote: [remote] });
    expect(plan.changes).toEqual([
      {
        key: 'meal-a',
        kind: 'move',
        remoteId: 'r-a',
        before: { date: '2026-12-10', time: '18:00', minutes: 30, summary: a.summary },
        after: { date: '2026-12-11', time: '19:00', minutes: 30, summary: a.summary },
      },
    ]);
    expect(plan.update).toEqual([]);
    expect(plan.touch).toEqual([{ ...recA, etag: 'e2', hash: '' }]);
  });

  it('only the title changed is a rename; both is a move with the new title', () => {
    const renamed = remoteOf(recA, { etag: 'e2', summary: 'Pizza' });
    expect(
      planSync({ ...base, local: [a], records: [recA], remote: [renamed] }).changes[0]?.kind,
    ).toBe('rename');
    const both = remoteOf(recA, {
      etag: 'e2',
      summary: 'Pizza',
      start: { date: '2026-12-12', time: '18:00' },
    });
    const change = planSync({ ...base, local: [a], records: [recA], remote: [both] }).changes[0];
    expect(change?.kind).toBe('move');
    expect(change?.after?.summary).toBe('Pizza');
  });

  it('a deletion outside, found by the record, becomes `delete` and drops the record', () => {
    const deleted: RemoteEvent = { ...remoteOf(recA, { etag: 'e3', deleted: true }) };
    delete deleted.key;
    const plan = planSync({ ...base, local: [a], records: [recA], remote: [deleted] });
    expect(plan.changes.map((c) => c.kind)).toEqual(['delete']);
    expect(plan.dropRecords).toEqual(['meal-a']);
    expect(plan.create).toEqual([]);
  });

  it('a new foreign event becomes `create` once', () => {
    const foreign: RemoteEvent = {
      remoteId: 'f1',
      etag: 'x',
      start: { date: '2026-12-20' },
      summary: 'Grillen bei Nachbarn',
      deleted: false,
    };
    const first = planSync({ ...base, local: [], remote: [foreign] });
    expect(first.changes).toEqual([
      {
        key: foreignKey('f1'),
        kind: 'create',
        remoteId: 'f1',
        after: { date: '2026-12-20', summary: 'Grillen bei Nachbarn' },
      },
    ]);
    expect(first.seen).toEqual(['f1']);
    expect(
      planSync({ ...base, local: [], remote: [foreign], seenForeign: new Set(['f1']) }).changes,
    ).toEqual([]);
  });

  it('an own event outside without a record is taken over, updated only if it differs', () => {
    const same = remoteOf(recA);
    const taken = planSync({ ...base, local: [a], remote: [same] });
    expect(taken.create).toEqual([]);
    expect(taken.update).toEqual([]);
    expect(taken.touch[0]?.hash).toBe(eventHash(a));
    const other = planSync({ ...base, local: [a], remote: [remoteOf(recA, { summary: 'alt' })] });
    expect(other.update).toEqual([{ remoteId: 'r-a', event: a }]);
  });

  it('removes a locally deleted event in the window, only drops the record before it', () => {
    const old = recordOf(event('meal-old', '2026-10-20'), 'r-old', 'e');
    const plan = planSync({ ...base, local: [], records: [recA, old] });
    expect(plan.remove).toEqual(['r-a']);
    expect(plan.dropRecords).toEqual(['meal-old']);
  });

  it('writes and removes nothing for a waiting key', () => {
    const pending = new Set(['meal-a', 'meal-b']);
    const changed = { ...a, summary: 'neu' };
    const recB = recordOf(event('meal-b', '2026-12-11'), 'r-b', 'e');
    const plan = planSync({ ...base, local: [changed], records: [recA, recB], pending });
    expect([plan.update, plan.remove, plan.create]).toEqual([[], [], []]);
  });

  it('writes at most 500 in a run, the earliest first', () => {
    const local = Array.from({ length: 600 }, (_, i) =>
      event(
        `meal-${String(i).padStart(3, '0')}`,
        `2027-${String(1 + (i % 12)).padStart(2, '0')}-01`,
      ),
    );
    const plan = planSync({ ...base, local });
    expect(plan.create).toHaveLength(MAX_WRITES);
    expect(plan.create[0]?.date).toBe('2027-01-01');
  });
});

// Tests the plan use cases on an in-memory store: findings, move, delete with undo, snapshot from today − 14 (ADR-007, ADR-017).
import { beforeEach, describe, expect, it } from 'vitest';
import { planSnapshotResponse } from '../domain/contract/plan.ts';
import type { RecipeDraft } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPerson } from './people.ts';
import { createPlanEntry, deletePlanEntry, listPlan, updatePlanEntry } from './plan.ts';
import { createRecipe } from './recipes.ts';
import { planSnapshot } from './snapshot.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const draft = (title: string, fixed: boolean): RecipeDraft => ({
  title,
  basis: fixed ? { kind: 'fixed', amount: 1, unit: 'Blech' } : { kind: 'person' },
  ingredients: [{ amount: 100, unit: 'g', name: 'Mehl' }],
  steps: ['Verrühren.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

let store: DocumentStore;
let ctx: CommandContext;
let soup: string;
let cake: string;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(3)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-20T10:00:00.000Z', newId: () => id((ids += 1)) };
  const first = createRecipe(store, ctx, draft('Linsensuppe', false));
  const second = createRecipe(store, ctx, draft('Blechkuchen', true));
  soup = first.ok ? first.value.id : '';
  cake = second.ok ? second.value.id : '';
});

const tuesdayDinner = (extra: Record<string, unknown> = {}) => ({
  date: '2026-11-17',
  mealId: 'abend',
  recipeId: soup,
  persons: 2,
  ...extra,
});

describe('createPlanEntry', () => {
  it('creates version 1 with cooked false, even when the input says true', () => {
    const result = createPlanEntry(store, ctx, tuesdayDinner({ cooked: true }));
    expect(result).toMatchObject({ ok: true, value: { id: id(3), version: 1 } });
    expect(listPlan(store, { from: '2026-11-01' }).entries).toEqual([
      {
        entry: { ...tuesdayDinner(), id: id(3), cooked: false, time: '18:00', minutes: 60 },
        version: 1,
      },
    ]);
  });

  it('takes time and minutes from the meal when missing, and keeps given ones (M1)', () => {
    createPlanEntry(store, ctx, tuesdayDinner());
    createPlanEntry(store, ctx, tuesdayDinner({ date: '2026-11-18', time: '19:15', minutes: 30 }));
    const [first, second] = listPlan(store, { from: '2026-11-01' }).entries;
    expect(first?.entry).toMatchObject({ time: '18:00', minutes: 60 });
    expect(second?.entry).toMatchObject({ time: '19:15', minutes: 30 });
  });

  it('takes persons who exist and names an unknown one', () => {
    const person = createPerson(store, ctx, { name: 'Ada' });
    const personId = person.ok ? person.value.id : '';
    expect(createPlanEntry(store, ctx, tuesdayDinner({ personIds: [personId] })).ok).toBe(true);
    expect(createPlanEntry(store, ctx, tuesdayDinner({ personIds: [personId, id(98)] }))).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'personIds.1', code: 'unknown-person' }],
    });
  });

  it('never takes origin from the request', () => {
    createPlanEntry(store, ctx, tuesdayDinner({ origin: 'auto' }));
    expect(listPlan(store, { from: '2026-11-01' }).entries[0]?.entry.origin).toBeUndefined();
  });

  it('takes a free text without recipe', () => {
    const result = createPlanEntry(store, ctx, {
      date: '2026-11-17',
      mealId: 'mittag',
      text: 'Reste',
      persons: 1,
    });
    expect(result.ok).toBe(true);
  });

  it('names an unknown meal and an unknown recipe', () => {
    expect(
      createPlanEntry(store, ctx, tuesdayDinner({ mealId: 'brunch', recipeId: id(99) })),
    ).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [
        { level: 'error', path: 'mealId', code: 'unknown-meal' },
        { level: 'error', path: 'recipeId', code: 'unknown-recipe' },
      ],
    });
  });

  it('allows a multiple only for a recipe with fixed basis', () => {
    expect(createPlanEntry(store, ctx, tuesdayDinner({ multiple: 2 }))).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'multiple', code: 'multiple-needs-fixed' }],
    });
    expect(createPlanEntry(store, ctx, tuesdayDinner({ recipeId: cake, multiple: 2 })).ok).toBe(
      true,
    );
  });

  it('refuses an entry without recipe and text', () => {
    const result = createPlanEntry(store, ctx, { date: '2026-11-17', mealId: 'abend', persons: 2 });
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('updatePlanEntry and deletePlanEntry', () => {
  it('moves an entry to another day and meal; a wrong version is a conflict', () => {
    createPlanEntry(store, ctx, tuesdayDinner());
    const moved = tuesdayDinner({ date: '2026-11-19', mealId: 'mittag', persons: 4 });
    expect(updatePlanEntry(store, ctx, id(3), 1, moved)).toMatchObject({
      ok: true,
      value: { version: 2 },
    });
    expect(listPlan(store, { from: '2026-11-01' }).entries[0]?.entry).toMatchObject({
      date: '2026-11-19',
      mealId: 'mittag',
      persons: 4,
    });
    expect(updatePlanEntry(store, ctx, id(3), 1, moved)).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 2,
    });
  });

  it('makes an entry Smutje planned manual when its recipe changes, not when only the time does', () => {
    createPlanEntry(store, ctx, tuesdayDinner());
    const auto = { ...listPlan(store, { from: '2026-11-01' }).entries[0]?.entry, origin: 'auto' };
    store.write({ command: 'test', by: 'crew', at: ctx.now }, [
      { type: 'put', kind: 'plan-entry', id: id(3), expectedVersion: 1, data: auto },
    ]);
    updatePlanEntry(store, ctx, id(3), 2, tuesdayDinner({ time: '18:30' }));
    expect(listPlan(store, { from: '2026-11-01' }).entries[0]?.entry.origin).toBe('auto');
    updatePlanEntry(store, ctx, id(3), 3, tuesdayDinner({ recipeId: cake }));
    expect(listPlan(store, { from: '2026-11-01' }).entries[0]?.entry.origin).toBe('manual');
  });

  it('keeps the leftover of an entry the form sends without it, until a recipe is chosen (M4)', () => {
    const rest = { date: '2026-11-17', mealId: 'abend', text: 'Rest von Linsensuppe', persons: 2 };
    createPlanEntry(store, ctx, { ...rest, leftoverId: id(90) });
    const entry = () => listPlan(store, { from: '2026-11-01' }).entries[0]?.entry;
    expect(entry()?.leftoverId).toBe(id(90));
    expect(updatePlanEntry(store, ctx, id(3), 1, { ...rest, persons: 1 }).ok).toBe(true);
    expect(entry()).toMatchObject({ persons: 1, leftoverId: id(90) });
    // A sent leftover never replaces the stored one.
    updatePlanEntry(store, ctx, id(3), 2, { ...rest, leftoverId: id(91) });
    expect(entry()?.leftoverId).toBe(id(90));
    updatePlanEntry(store, ctx, id(3), 3, tuesdayDinner());
    expect(entry()?.leftoverId).toBeUndefined();
  });

  it('answers not-found for an unknown id', () => {
    expect(updatePlanEntry(store, ctx, id(50), 1, tuesdayDinner())).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(deletePlanEntry(store, ctx, id(50), 1)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('deletes, and undo brings the entry back', () => {
    createPlanEntry(store, ctx, tuesdayDinner());
    const deleted = deletePlanEntry(store, ctx, id(3), 1);
    expect(listPlan(store, { from: '2026-11-01' }).entries).toEqual([]);
    if (!deleted.ok) throw new Error('not deleted');
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(listPlan(store, { from: '2026-11-01' }).entries).toHaveLength(1);
  });

  it('undo of a move puts the entry back', () => {
    createPlanEntry(store, ctx, tuesdayDinner());
    const moved = updatePlanEntry(store, ctx, id(3), 1, tuesdayDinner({ date: '2026-11-19' }));
    if (!moved.ok) throw new Error('not moved');
    expect(undoTx(store, ctx, moved.value.tx).ok).toBe(true);
    expect(listPlan(store, { from: '2026-11-01' }).entries[0]?.entry.date).toBe('2026-11-17');
  });
});

describe('listPlan and planSnapshot', () => {
  it('lists by date, then meal order of the settings, within the range, and counts invalid ones', () => {
    createPlanEntry(store, ctx, tuesdayDinner({ date: '2026-11-18' }));
    createPlanEntry(store, ctx, tuesdayDinner({ mealId: 'abend' }));
    createPlanEntry(store, ctx, tuesdayDinner({ mealId: 'fruehstueck' }));
    createPlanEntry(store, ctx, tuesdayDinner({ date: '2026-11-25' }));
    store.write({ command: 'test', by: 'crew', at: ctx.now }, [
      { type: 'put', kind: 'plan-entry', id: 'kaputt', expectedVersion: null, data: { x: 1 } },
    ]);
    const { entries, invalid } = listPlan(store, { from: '2026-11-17', to: '2026-11-22' });
    expect(entries.map((e) => `${e.entry.date} ${e.entry.mealId}`)).toEqual([
      '2026-11-17 fruehstueck',
      '2026-11-17 abend',
      '2026-11-18 abend',
    ]);
    expect(invalid).toBe(1);
  });

  it('keeps entries from today − 14 days in the snapshot', () => {
    createPlanEntry(store, ctx, tuesdayDinner({ date: '2026-11-05' }));
    createPlanEntry(store, ctx, tuesdayDinner({ date: '2026-11-06' }));
    const snapshot = planSnapshot(store, '2026-11-20');
    expect(planSnapshotResponse.parse(snapshot).entries.map((e) => e.entry.date)).toEqual([
      '2026-11-06',
    ]);
    expect(snapshot.seq).toBe(store.lastSeq());
  });
});

// Tests plan proposals against a real store: create, preview, apply two of three, undo, conflict, shopping hint, 14 days (P9, ADR-019).
import { beforeEach, describe, expect, it } from 'vitest';
import { createProposalResponse, previewProposalResponse } from '../domain/contract/proposals.ts';
import type { PlanProposal } from '../domain/model/plan-proposal.ts';
import { planEntrySchema, type Food, type RecipeDraft } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPerson } from './people.ts';
import { createPlanEntry, listPlan } from './plan.ts';
import { applyProposal } from './proposal-apply.ts';
import {
  createPlanProposal,
  discardProposal,
  listProposals,
  previewProposal,
} from './proposals.ts';
import { createRecipe } from './recipes.ts';
import { createShoppingList } from './shopping.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = '2026-11-21';
const zwiebel: Food = {
  id: 'zwiebel',
  name: 'Zwiebel',
  synonyms: [],
  aisle: 'gemuese',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
};
const draft = (title: string): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Zwiebel', foodId: 'zwiebel' }],
  steps: ['Kochen.'],
  totalMinutes: 30,
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

let store: DocumentStore;
let ctx: CommandContext;

const created = (result: { ok: boolean; value?: { id: string } }): string => {
  if (!result.ok || result.value === undefined) throw new Error('not created');
  return result.value.id;
};
const place = (date: string) => ({ date, mealId: 'abend' });
const entries = () => listPlan(store, { from: TODAY }).entries.map(({ entry }) => entry);
function create(dates: string[]) {
  const result = createPlanProposal(store, ctx, { slots: dates.map(place) }, TODAY);
  if (!result.ok) throw new Error('not planned');
  return createProposalResponse.parse(result.value);
}

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-21T10:00:00.000Z', newId: () => id((ids += 1)) };
  store.write({ command: 'food.seed', by: 'system', at: ctx.now }, [
    { type: 'put', kind: 'food', id: 'zwiebel', expectedVersion: null, data: zwiebel },
  ]);
  created(createPerson(store, ctx, { name: 'Anna' }));
  created(createPerson(store, ctx, { name: 'Ben' }));
  for (const title of ['Suppe 1', 'Suppe 2', 'Suppe 3']) {
    created(createRecipe(store, ctx, draft(title)));
  }
});

describe('plan proposals', () => {
  it('creates, previews and applies two of three changes as planned by Smutje', () => {
    const made = create(['2026-11-23', '2026-11-24', '2026-11-25']);
    expect(made.proposal?.changes).toHaveLength(3);
    expect(made.dropped).toEqual([]);
    expect(listProposals(store, ctx.now).map((p) => p.id)).toEqual([made.id]);

    const preview = previewProposalResponse.parse(previewProposal(store, made.id ?? '', TODAY));
    expect(preview.changes.map((c) => c.index)).toEqual([0, 1, 2]);
    expect(Object.keys(preview.titles)).toHaveLength(3);

    const applied = applyProposal(store, ctx, { id: made.id, accept: [0, 2] }, TODAY);
    expect(applied).toMatchObject({ ok: true, value: { applied: 2, shoppingAffected: false } });
    expect(entries().map((e) => [e.date, e.origin, e.persons, e.time])).toEqual([
      ['2026-11-23', 'auto', 2, '18:00'],
      ['2026-11-25', 'auto', 2, '18:00'],
    ]);
    expect(listProposals(store, ctx.now)).toEqual([]);
  });

  it('undo takes everything back and brings back the proposal', () => {
    const made = create(['2026-11-23', '2026-11-24']);
    const applied = applyProposal(store, ctx, { id: made.id, accept: [0, 1] }, TODAY);
    if (!applied.ok || applied.value.tx === null) throw new Error('not applied');
    expect(entries()).toHaveLength(2);
    expect(undoTx(store, ctx, applied.value.tx).ok).toBe(true);
    expect(entries()).toEqual([]);
    expect(listProposals(store, ctx.now).map((p) => p.id)).toEqual([made.id]);
  });

  it('skips taken places and asks for at least one', () => {
    created(
      createPlanEntry(store, ctx, {
        date: '2026-11-23',
        mealId: 'abend',
        text: 'Pizza',
        persons: 2,
      }),
    );
    const made = create(['2026-11-23', '2026-11-24']);
    expect(made.dropped).toEqual([{ date: '2026-11-23', mealId: 'abend', code: 'slot-taken' }]);
    expect(made.proposal?.changes).toHaveLength(1);
    const none = createPlanProposal(store, ctx, { slots: [] }, TODAY);
    expect(none).toMatchObject({ ok: false, findings: [{ code: 'no-slots' }] });
  });

  it('changes nothing when an entry changed since the proposal', () => {
    const entryId = created(
      createPlanEntry(store, ctx, {
        date: '2026-11-24',
        mealId: 'abend',
        text: 'Brot',
        persons: 2,
      }),
    );
    // Make it an entry Smutje planned, version 2.
    const doc = store.get('plan-entry', entryId);
    const entry = planEntrySchema.parse(doc?.data);
    store.write({ command: 'test', by: 'crew', at: ctx.now }, [
      {
        type: 'put',
        kind: 'plan-entry',
        id: entryId,
        expectedVersion: 1,
        data: { ...entry, origin: 'auto' },
      },
    ]);
    const proposal: PlanProposal = {
      format: 'smutje.plan-proposal',
      version: 1,
      source: 'planner',
      changes: [
        { op: 'add', date: '2026-11-25', mealId: 'abend', text: 'Toast' },
        { op: 'remove', entryId },
      ],
    };
    const stale = applyProposal(
      store,
      ctx,
      { id: null, proposal, entryVersions: { [entryId]: 1 }, accept: [0, 1] },
      TODAY,
    );
    expect(stale).toMatchObject({ ok: false, reason: 'conflict', actualVersion: 2 });
    expect(entries()).toHaveLength(1);
    const fresh = applyProposal(
      store,
      ctx,
      { id: null, proposal, entryVersions: { [entryId]: 2 }, accept: [0, 1] },
      TODAY,
    );
    expect(fresh).toMatchObject({ ok: true, value: { applied: 2 } });
    expect(entries().map((e) => e.text)).toEqual(['Toast']);
  });

  it('says when the shopping list no longer fits the plan', () => {
    expect(createShoppingList(store, ctx, { from: '2026-11-23', to: '2026-11-29' }).ok).toBe(true);
    const inside = create(['2026-11-24']);
    expect(applyProposal(store, ctx, { id: inside.id, accept: [0] }, TODAY)).toMatchObject({
      ok: true,
      value: { shoppingAffected: true },
    });
    const outside = create(['2026-11-30']);
    expect(applyProposal(store, ctx, { id: outside.id, accept: [0] }, TODAY)).toMatchObject({
      ok: true,
      value: { shoppingAffected: false },
    });
  });

  it('no longer lists a proposal older than 14 days and discards one', () => {
    const made = create(['2026-11-23']);
    expect(listProposals(store, '2026-12-05T10:00:00.000Z')).toHaveLength(1);
    expect(listProposals(store, '2026-12-05T10:00:00.001Z')).toEqual([]);
    expect(discardProposal(store, ctx, made.id ?? '', made.version ?? 0).ok).toBe(true);
    expect(listProposals(store, ctx.now)).toEqual([]);
  });
});

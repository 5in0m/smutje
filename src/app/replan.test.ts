// Tests „Umplanen“ against a real store: findings, variants with versions, applying a replacement as planned by hand, swapping entries planned by hand (P9, ADR-019).
import { beforeEach, describe, expect, it } from 'vitest';
import { replanResponse } from '../domain/contract/replan.ts';
import type { PlanProposal } from '../domain/model/plan-proposal.ts';
import { planEntrySchema, type PlanEntry, type RecipeDraft } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPlanEntry, listPlan } from './plan.ts';
import { applyProposal } from './proposal-apply.ts';
import { createRecipe } from './recipes.ts';
import { replanEntry } from './replan.ts';
import { undoTx } from './undo.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = '2026-11-21';
const draft = (title: string): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Salz' }],
  steps: ['Kochen.'],
  totalMinutes: 30,
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

let store: DocumentStore;
let ctx: CommandContext;
let lasagne: string;

const created = (result: { ok: boolean; value?: { id: string } }): string => {
  if (!result.ok || result.value === undefined) throw new Error('not created');
  return result.value.id;
};
const entries = () => listPlan(store, { from: TODAY }).entries.map(({ entry }) => entry);
/** `stored`: fields only the server sets (origin, cooked), written as version 2. */
function entry(date: string, fields: Partial<PlanEntry>, stored?: Partial<PlanEntry>): string {
  const entryId = created(
    createPlanEntry(store, ctx, { date, mealId: 'abend', persons: 2, ...fields }),
  );
  if (stored === undefined) return entryId;
  const data = planEntrySchema.parse(store.get('plan-entry', entryId)?.data);
  store.write({ command: 'test', by: 'crew', at: ctx.now }, [
    {
      type: 'put',
      kind: 'plan-entry',
      id: entryId,
      expectedVersion: 1,
      data: { ...data, ...stored },
    },
  ]);
  return entryId;
}

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-21T10:00:00.000Z', newId: () => id((ids += 1)) };
  lasagne = created(createRecipe(store, ctx, draft('Lasagne')));
});

describe('replanEntry', () => {
  it('finds nothing for an unknown, a cooked and a past entry', () => {
    const past = entry('2026-11-20', { text: 'Brot' });
    const cooked = entry('2026-11-23', { text: 'Toast' }, { cooked: true });
    const code = (entryId: string) => {
      const result = replanEntry(store, entryId, { replacement: null }, TODAY);
      return result.ok ? undefined : result.reason === 'invalid' ? result.findings[0]?.code : '';
    };
    expect(code(id(999))).toBe('unknown-entry');
    expect(code(cooked)).toBe('cooked');
    expect(code(past)).toBe('past');
  });

  it('applies a replacement by hand and undo brings the lasagne back', () => {
    const monday = entry('2026-11-23', { recipeId: lasagne }, { origin: 'auto' });
    const result = replanEntry(
      store,
      monday,
      { replacement: { text: 'Pizza essen gehen' } },
      TODAY,
    );
    if (!result.ok) throw new Error('no variants');
    const answer = replanResponse.parse(result.value);
    const [first] = answer.variants;
    expect(first?.kind).toBe('move');
    expect(first?.entryVersions).toEqual({ [monday]: 2 });
    expect(answer.titles).toEqual({ [lasagne]: 'Lasagne' });
    expect(Object.keys(answer.before)).toEqual([monday]);

    const applied = applyProposal(
      store,
      ctx,
      {
        id: null,
        proposal: first?.proposal,
        entryVersions: first?.entryVersions,
        accept: [0, 1],
        allowEntryIds: [monday],
      },
      TODAY,
    );
    if (!applied.ok || applied.value.tx === null) throw new Error('not applied');
    expect(entries().map((e) => [e.date, e.text ?? 'Lasagne', e.origin])).toEqual([
      ['2026-11-23', 'Pizza essen gehen', 'manual'],
      ['2026-11-24', 'Lasagne', 'auto'],
    ]);
    expect(undoTx(store, ctx, applied.value.tx).ok).toBe(true);
    expect(entries().map((e) => [e.date, e.recipeId])).toEqual([['2026-11-23', lasagne]]);
  });

  it('drops an entry planned by hand only when the user replans at it', () => {
    const monday = entry('2026-11-23', { recipeId: lasagne });
    const result = replanEntry(store, monday, { replacement: null }, TODAY);
    if (!result.ok) throw new Error('no variants');
    const drop = result.value.variants.find((v) => v.kind === 'drop');
    const apply = (allowEntryIds?: string[]) =>
      applyProposal(
        store,
        ctx,
        {
          id: null,
          proposal: drop?.proposal,
          entryVersions: drop?.entryVersions,
          accept: [0],
          allowEntryIds,
        },
        TODAY,
      );
    expect(apply()).toMatchObject({ ok: true, value: { applied: 0 } });
    expect(apply([monday])).toMatchObject({ ok: true, value: { applied: 1 } });
    expect(entries()).toEqual([]);
  });

  it('swaps two entries planned by hand', () => {
    const monday = entry('2026-11-23', { recipeId: lasagne });
    const tuesday = entry('2026-11-24', { text: 'Suppe' });
    const proposal: PlanProposal = {
      format: 'smutje.plan-proposal',
      version: 1,
      source: 'planner',
      changes: [
        { op: 'move', entryId: monday, date: '2026-11-24', mealId: 'abend' },
        { op: 'move', entryId: tuesday, date: '2026-11-23', mealId: 'abend' },
      ],
    };
    const applied = applyProposal(
      store,
      ctx,
      {
        id: null,
        proposal,
        entryVersions: { [monday]: 1, [tuesday]: 1 },
        accept: [0, 1],
        allowEntryIds: [monday, tuesday],
      },
      TODAY,
    );
    expect(applied).toMatchObject({ ok: true, value: { applied: 2 } });
    expect(entries().map((e) => [e.date, e.text ?? 'Lasagne', e.origin ?? 'manual'])).toEqual([
      ['2026-11-23', 'Suppe', 'manual'],
      ['2026-11-24', 'Lasagne', 'manual'],
    ]);
  });

  it('rejects an unknown replacement recipe', () => {
    const monday = entry('2026-11-23', { recipeId: lasagne }, { origin: 'auto' });
    const result = replanEntry(store, monday, { replacement: { recipeId: id(998) } }, TODAY);
    expect(result).toMatchObject({ ok: false, findings: [{ code: 'unknown-recipe' }] });
  });
});

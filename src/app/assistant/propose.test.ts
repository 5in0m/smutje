// Tests a plan proposal from outside against a real store: what does not fit drops out, `source` and `from` are set by the server, versions, the limit of 20, applying as planned by hand (ADR-037).
import { beforeEach, describe, expect, it } from 'vitest';
import { planProposalDocSchema } from '../../domain/model/plan-proposal.ts';
import type { RecipeDraft } from '../../domain/model/schema.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { createDocumentStore } from '../../storage/sqlite/document-store.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import type { CommandContext } from '../context.ts';
import { createPlanEntry, listPlan, updatePlanEntry } from '../plan.ts';
import { applyProposal } from '../proposal-apply.ts';
import { createRecipe } from '../recipes.ts';
import { submitExternalProposal } from './propose.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = '2026-11-21';
const FROM = { channel: 'mcp' as const, keyName: 'Testschlüssel' };
const draft: RecipeDraft = {
  title: 'Kürbissuppe',
  basis: { kind: 'person' },
  ingredients: [{ amount: 200, unit: 'g', name: 'Kürbis' }],
  steps: ['Kochen.'],
  totalMinutes: 30,
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};

let store: DocumentStore;
let ctx: CommandContext;
let recipeId: string;

const proposal = (changes: object[]) => ({ format: 'smutje.plan-proposal', version: 1, changes });
const add = (date: string, extra: object) => ({ op: 'add', date, mealId: 'abend', ...extra });
const submit = (changes: object[]) =>
  submitExternalProposal(store, ctx, { proposal: proposal(changes), from: FROM }, TODAY);
const stored = (proposalId: string) =>
  planProposalDocSchema.parse(store.get('plan-proposal', proposalId)?.data);
function value<T>(result: { ok: boolean; value?: T }): T {
  if (!result.ok || result.value === undefined) throw new Error('failed');
  return result.value;
}

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(5)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-21T10:00:00.000Z', newId: () => id((ids += 1)) };
  recipeId = value(createRecipe(store, ctx, draft)).id;
});

describe('submitExternalProposal', () => {
  it('stores what fits with source external and the key name, and names what dropped', () => {
    const result = submit([
      add('2026-11-23', { recipeId }),
      add('2026-11-24', { recipeId: id(999) }),
    ]);
    expect(result).toMatchObject({
      ok: true,
      accepted: 1,
      dropped: [{ index: 1, code: 'unknown-recipe' }],
    });
    if (!result.ok) return;
    const doc = stored(result.id);
    expect(doc.proposal.source).toBe('external');
    expect(doc.proposal.changes).toHaveLength(1);
    expect(doc.from).toEqual({ channel: 'mcp', keyName: 'Testschlüssel' });
  });

  it('stores nothing when no change is left', () => {
    const result = submit([add('2026-11-20', { recipeId })]);
    expect(result).toEqual({
      ok: false,
      code: 'nothing-left',
      dropped: [{ index: 0, code: 'past' }],
    });
    expect(store.list('plan-proposal')).toHaveLength(0);
  });

  it('rejects a proposal that does not fit the schema, with the paths', () => {
    const result = submitExternalProposal(
      store,
      ctx,
      {
        proposal: { ...proposal([add('2026-11-23', { recipeId })]), source: 'planner' },
        from: FROM,
      },
      TODAY,
    );
    expect(result).toEqual({ ok: false, code: 'invalid', paths: [''] });
  });

  it('may remove an entry planned by hand and keeps its version', () => {
    const entry = value(
      createPlanEntry(store, ctx, {
        date: '2026-11-23',
        mealId: 'abend',
        text: 'Pizza',
        persons: 2,
      }),
    );
    const updated = value(
      updatePlanEntry(store, ctx, entry.id, entry.version, {
        date: '2026-11-23',
        mealId: 'abend',
        text: 'Pizza mit Pilzen',
        persons: 2,
      }),
    );
    const result = submit([{ op: 'remove', entryId: entry.id }]);
    expect(result).toMatchObject({ ok: true, accepted: 1, dropped: [] });
    if (!result.ok) return;
    expect(stored(result.id).entryVersions).toEqual({ [entry.id]: updated.version });
    expect(updated.version).toBe(2);
  });

  it('refuses the 21st open proposal from outside', () => {
    for (let n = 0; n < 20; n += 1) {
      expect(submit([add('2026-11-23', { recipeId })]).ok).toBe(true);
    }
    expect(submit([add('2026-11-23', { recipeId })])).toEqual({
      ok: false,
      code: 'too-many-proposals',
    });
  });

  it('applies as planned by hand', () => {
    const result = submit([add('2026-11-23', { recipeId })]);
    if (!result.ok) throw new Error('not stored');
    const applied = value(applyProposal(store, ctx, { id: result.id, accept: [0] }, TODAY));
    expect(applied.applied).toBe(1);
    const entries = listPlan(store, { from: TODAY }).entries.map(({ entry }) => entry);
    expect(entries).toMatchObject([{ date: '2026-11-23', recipeId, origin: 'manual' }]);
  });
});

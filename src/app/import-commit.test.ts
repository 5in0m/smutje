// Tests saving an import: create and replace in one command, undo with learned spellings, conflict, broken draft (ADR-031).
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecipeDraft } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import type { CommandContext } from './context.ts';
import { getFood } from './foods.ts';
import { commitImport } from './import-commit.ts';
import { importStore, testContext } from './import-test-support.ts';
import { createRecipe, getRecipe, listRecipes, setRecipeNotes } from './recipes.ts';
import { undoTx } from './undo.ts';

const draft = (title: string): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Sahne', foodId: 'schmand' }],
  steps: ['Rühren.'],
  tags: [],
  source: { kind: 'link', url: 'https://rezepte.example/a', key: title },
  reviewNotes: [],
});

let store: DocumentStore;
let ctx: CommandContext;
let existingId: string;

beforeEach(() => {
  ({ store } = importStore());
  ctx = testContext();
  const created = createRecipe(store, ctx, draft('Alt'));
  if (!created.ok) throw new Error('setup');
  existingId = created.value.id;
});

describe('cooking notes on a repeated import (N1)', () => {
  it('keeps the notes and moves the note of a vanished step to the kitchen notes', () => {
    const three = createRecipe(store, ctx, { ...draft('Drei'), steps: ['a', 'b', 'c'] });
    if (!three.ok) throw new Error('setup');
    const noted = setRecipeNotes(store, ctx, three.value.id, {
      version: 1,
      stepNotes: [
        { step: 0, text: 'Eins' },
        { step: 2, text: 'Länger backen' },
      ],
      kitchenNotes: 'Mehr Salz.',
    });
    if (!noted.ok) throw new Error('setup');
    const result = commitImport(store, ctx, {
      items: [
        {
          draft: { ...draft('Drei'), steps: ['a', 'b'], kitchenNotes: 'Fremd' },
          action: 'replace',
          existingId: three.value.id,
          expectedVersion: 2,
        },
      ],
      corrections: [],
    });
    expect(result.ok).toBe(true);
    expect(getRecipe(store, three.value.id)?.recipe).toMatchObject({
      steps: ['a', 'b'],
      stepNotes: [{ step: 0, text: 'Eins' }],
      kitchenNotes: 'Mehr Salz.\nSchritt 3: Länger backen',
    });
  });
});

describe('commitImport', () => {
  it('creates and replaces in one command; undo takes both and the learned spelling back', () => {
    const result = commitImport(store, ctx, {
      items: [
        { draft: draft('Neu'), action: 'create' },
        { draft: draft('Alt geändert'), action: 'replace', existingId, expectedVersion: 1 },
        { draft: draft('Egal'), action: 'skip' },
      ],
      corrections: [{ text: 'Sahne', foodId: 'schmand' }],
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.value).toMatchObject({ created: 1, replaced: 1, skipped: 1 });
    const tx = result.value.tx ?? 0;
    expect(new Set(store.changesOfTx(tx).map((c) => c.kind))).toEqual(new Set(['recipe', 'food']));
    expect(getRecipe(store, existingId)?.recipe).toMatchObject({
      title: 'Alt geändert',
      status: 'review',
    });
    expect(listRecipes(store).recipes.map((r) => [r.title, r.status])).toEqual([
      ['Alt geändert', 'review'],
      ['Neu', 'review'],
    ]);
    expect(getFood(store, 'schmand')?.food.learned).toEqual(['sahne']);

    expect(undoTx(store, ctx, tx).ok).toBe(true);
    expect(listRecipes(store).recipes.map((r) => [r.title, r.status])).toEqual([
      ['Alt', 'approved'],
    ]);
    expect(getFood(store, 'schmand')?.food.learned).toBeUndefined();
  });

  it('writes nothing on a wrong version', () => {
    const seq = store.lastSeq();
    const result = commitImport(store, ctx, {
      items: [
        { draft: draft('Neu'), action: 'create' },
        { draft: draft('Alt'), action: 'replace', existingId, expectedVersion: 7 },
      ],
      corrections: [],
    });
    expect(result).toEqual({ ok: false, reason: 'conflict', actualVersion: 1 });
    expect(store.lastSeq()).toBe(seq);
  });

  it('refuses a broken draft and a replace without version', () => {
    const broken = commitImport(store, ctx, {
      items: [{ draft: { ...draft('X'), title: '' }, action: 'create' }],
      corrections: [],
    });
    expect(broken).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ path: 'items.0.draft.title' }],
    });
    const noVersion = commitImport(store, ctx, {
      items: [{ draft: draft('X'), action: 'replace', existingId }],
      corrections: [],
    });
    expect(noVersion).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ code: 'replace-needs-version' }],
    });
  });

  it('writes nothing when there is nothing to do', () => {
    const seq = store.lastSeq();
    expect(
      commitImport(store, ctx, { items: [{ draft: draft('X'), action: 'skip' }], corrections: [] }),
    ).toEqual({ ok: true, value: { created: 0, replaced: 0, skipped: 1, tx: null } });
    expect(store.lastSeq()).toBe(seq);
  });
});

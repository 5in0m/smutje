// Tests the cooking notes with AI against an invented AI client and the invented answers in the repository: preview, apply one of two, undo, budget, save as note (N2, ADR-020).
import { beforeEach, describe, expect, it } from 'vitest';
import { monthOf } from '../domain/ai/cost.ts';
import type { RecipeDraft } from '../domain/model/schema.ts';
import type { AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { appendNote, applyNotes, germanDate, previewNotes } from './cook-notes.ts';
import {
  aiFixture,
  fakeAiClient,
  importStore,
  NOW,
  switchAiOn,
  testContext,
} from './import-test-support.ts';
import { createRecipe, getRecipe } from './recipes.ts';
import { undoTx } from './undo.ts';

const draft: RecipeDraft = {
  title: 'Erfundener Apfelkuchen',
  basis: { kind: 'person' },
  ingredients: [
    { name: 'Mehl', amount: 100, unit: 'g' },
    { name: 'Äpfel', amount: 1, unit: 'stueck' },
    { name: 'Zucker', amount: 50, unit: 'g' },
  ],
  steps: ['Teig rühren.', 'Äpfel schneiden.', 'Backen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};

let store: DocumentStore;
let usage: AiUsageStore;
let recipeId: string;

beforeEach(() => {
  ({ store, usage } = importStore());
  const created = createRecipe(store, testContext(), draft);
  if (!created.ok) throw new Error('recipe');
  recipeId = created.value.id;
});

function preview(fixture: string) {
  const ai = fakeAiClient({ recipeAnswer: aiFixture(fixture) });
  return previewNotes(
    { store, usage, client: ai.client, now: NOW },
    { recipeId, text: 'Die Hälfte Zucker reicht, 10 Minuten länger im Ofen.' },
  ).then((result) => ({ result, requests: ai.requests }));
}

describe('previewNotes', () => {
  it('shows the halved sugar (4 persons: 200 g → 100 g, per person 50 g → 25 g) and the step note', async () => {
    switchAiOn(store);
    const { result, requests } = await preview('notes-half.json');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.schemaName).toBe('recipe-notes');
    if (result?.ok !== true) throw new Error('preview');
    expect(result.changes.map((change) => change.kind)).toEqual(['amount', 'step-note']);
    expect(result.dropped).toBe(0);
    expect(result.before.ingredients[2]?.amount).toBe(50);
    expect(result.after.ingredients[2]?.amount).toBe(25);
    expect(result.after.stepNotes).toEqual([{ step: 2, text: '10 Minuten länger backen' }]);
    // nothing is written by the preview
    expect(getRecipe(store, recipeId)?.version).toBe(1);
  });

  it('drops both changes of notes-invalid.json', async () => {
    switchAiOn(store);
    const { result } = await preview('notes-invalid.json');
    expect(result).toMatchObject({ ok: true, changes: [], dropped: 2 });
  });

  it('keeps the valid change of notes-mixed.json', async () => {
    switchAiOn(store);
    const { result } = await preview('notes-mixed.json');
    expect(result).toMatchObject({
      ok: true,
      changes: [{ kind: 'kitchen-note', text: 'Mit Vanillesoße servieren' }],
      dropped: 1,
    });
  });

  it('answers no-key without a key and budget when the month is spent, without asking the AI', async () => {
    expect((await preview('notes-half.json')).result).toEqual({ ok: false, reason: 'no-key' });
    switchAiOn(store);
    usage.add(monthOf(NOW), 1_000_000_000_000);
    const { result, requests } = await preview('notes-half.json');
    expect(result).toEqual({ ok: false, reason: 'budget' });
    expect(requests).toHaveLength(0);
  });

  it('answers bad-answer when the answer fails the schema', async () => {
    switchAiOn(store);
    const ai = fakeAiClient({ recipeAnswer: '{"changes":[{"kind":"wish"}]}' });
    const result = await previewNotes(
      { store, usage, client: ai.client, now: NOW },
      { recipeId, text: 'egal' },
    );
    expect(result).toEqual({ ok: false, reason: 'bad-answer' });
  });

  it('is undefined for an unknown recipe', async () => {
    const ai = fakeAiClient();
    const result = await previewNotes(
      { store, usage, client: ai.client, now: NOW },
      { recipeId: '00000000-0000-4000-8000-000000000999', text: 'x' },
    );
    expect(result).toBeUndefined();
  });
});

describe('applyNotes', () => {
  it('applies one of two changes in one command, and undo brings the old recipe back', async () => {
    switchAiOn(store);
    const { result } = await preview('notes-half.json');
    if (result?.ok !== true) throw new Error('preview');
    const accepted = result.changes.filter((change) => change.kind === 'amount');
    const applied = applyNotes(store, testContext(), recipeId, {
      version: result.version,
      changes: accepted,
    });
    if (!applied.ok) throw new Error('apply');
    const after = getRecipe(store, recipeId);
    expect(after?.recipe.ingredients[2]).toEqual({
      name: 'Zucker',
      amount: 25,
      unit: 'g',
      foodId: 'zucker',
    });
    expect(after?.recipe.stepNotes).toBeUndefined();
    expect(after?.recipe.status).toBe('approved');

    expect(undoTx(store, testContext(), applied.value.tx).ok).toBe(true);
    expect(getRecipe(store, recipeId)?.recipe.ingredients[2]?.amount).toBe(50);
  });

  it('is a conflict on another version and invalid for an index outside', () => {
    const change = { kind: 'remove-ingredient', ingredient: 1 } as const;
    expect(applyNotes(store, testContext(), recipeId, { version: 2, changes: [change] })).toEqual({
      ok: false,
      reason: 'conflict',
      actualVersion: 1,
    });
    const outside = applyNotes(store, testContext(), recipeId, {
      version: 1,
      changes: [{ kind: 'step-note', step: 3, text: 'zu weit' }],
    });
    expect(outside).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('appendNote', () => {
  it('saves the text with the date of today on a new line', () => {
    const first = appendNote(
      store,
      testContext(),
      recipeId,
      { version: 1, text: ' Lecker. ' },
      '2026-11-21',
    );
    expect(first.ok).toBe(true);
    appendNote(store, testContext(), recipeId, { version: 2, text: 'Mehr Zimt.' }, '2026-11-22');
    expect(getRecipe(store, recipeId)?.recipe.kitchenNotes).toBe(
      '21.11.2026: Lecker.\n22.11.2026: Mehr Zimt.',
    );
  });

  it('writes the German date', () => {
    expect(germanDate('2026-01-05')).toBe('05.01.2026');
  });
});

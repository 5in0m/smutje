// Tests the AI task of the cooking notes with invented answers: checking and cutting, applying in order, removals last, no household data in the system text (N2, ADR-020).
import { describe, expect, it } from 'vitest';
import { buildFoodIndex } from '../foods/match.ts';
import type { Food, RecipeDraft } from '../model/schema.ts';
import {
  aiNoteChangesSchema,
  applyNoteChanges,
  NOTES_SYSTEM,
  recipeNotesTask,
  toNoteChanges,
  type AiNoteChanges,
} from './note-tasks.ts';

const recipe: RecipeDraft = {
  title: 'Erfundener Apfelkuchen von Tante Wilhelmine',
  basis: { kind: 'person' },
  ingredients: [
    { name: 'Mehl', amount: 100, unit: 'g' },
    { name: 'Äpfel', amount: 1, unit: 'stueck' },
    { name: 'Zucker', amount: 50, amountMax: 60, unit: 'g' },
  ],
  steps: ['Teig rühren.', 'Äpfel schneiden.', 'Backen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  stepNotes: [{ step: 2, text: 'Oberhitze' }],
};

const none = {
  ingredient: null,
  amount: null,
  unit: null,
  name: null,
  step: null,
  text: null,
  why: null,
};
const answer = (...changes: Partial<AiNoteChanges['changes'][number]>[]): AiNoteChanges =>
  aiNoteChangesSchema.parse({
    changes: changes.map((change) => ({ ...none, kind: 'kitchen-note', ...change })),
  });

const food = (id: string, name: string): Food => ({
  id,
  name,
  synonyms: [],
  aisle: 'sonstiges',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
});
const index = buildFoodIndex([food('zimt', 'Zimt')]);

describe('recipeNotesTask', () => {
  it('keeps recipe and text of the user out of the system text', () => {
    const task = recipeNotesTask(recipe, 'Weniger Zucker für Wilhelmine');
    expect(task.name).toBe('recipe-notes');
    expect(task.maxOutputTokens).toBe(2000);
    expect(task.system).toBe(NOTES_SYSTEM);
    expect(task.system).not.toContain('Wilhelmine');
    const parts = task.parts.map((part) => (part.type === 'text' ? part.text : ''));
    expect(parts[0]).toContain('Tante Wilhelmine');
    expect(parts[0]).toContain('"ingredient":2');
    expect(parts[0]).not.toContain('Oberhitze');
    expect(parts[1]).toContain('Weniger Zucker');
  });

  it('cuts the text of the user to 2000 characters', () => {
    const part = recipeNotesTask(recipe, 'x'.repeat(5000)).parts[1];
    expect(part?.type === 'text' ? part.text.length : 0).toBeLessThan(2100);
  });
});

describe('toNoteChanges', () => {
  it('halves an ingredient and adds a note to a step', () => {
    const result = toNoteChanges(
      answer(
        { kind: 'amount', ingredient: 2, amount: 25, why: 'Die Hälfte reicht.' },
        { kind: 'step-note', step: 2, text: '10 Minuten länger backen' },
      ),
      recipe,
    );
    expect(result).toEqual({
      changes: [
        { kind: 'amount', ingredient: 2, amount: 25, why: 'Die Hälfte reicht.' },
        { kind: 'step-note', step: 2, text: '10 Minuten länger backen' },
      ],
      dropped: 0,
    });
  });

  it('drops indexes outside, amounts outside (0, 100 000], empty texts and amounts without ingredient', () => {
    const result = toNoteChanges(
      answer(
        { kind: 'amount', ingredient: 99, amount: 10 },
        { kind: 'amount', ingredient: 0, amount: -1 },
        { kind: 'amount', ingredient: 0, amount: 100_001 },
        { kind: 'amount', amount: 5 },
        { kind: 'remove-ingredient', ingredient: 3 },
        { kind: 'step-note', step: 3, text: 'zu weit' },
        { kind: 'kitchen-note', text: '   ' },
        { kind: 'add-ingredient', name: '' },
        { kind: 'add-ingredient', name: 'Salz', amount: 0 },
      ),
      recipe,
    );
    expect(result).toEqual({ changes: [], dropped: 9 });
  });

  it('cuts texts to 2000 and reasons to 200 characters', () => {
    const { changes } = toNoteChanges(
      answer({ kind: 'kitchen-note', text: 'a'.repeat(3000), why: 'b'.repeat(300) }),
      recipe,
    );
    const [change] = changes;
    expect(change?.kind === 'kitchen-note' ? change.text.length : 0).toBe(2000);
    expect(change?.why?.length).toBe(200);
  });
});

describe('applyNoteChanges', () => {
  it('sets the amount per person: 50 g become 25 g, the range falls away', () => {
    const after = applyNoteChanges(recipe, [{ kind: 'amount', ingredient: 2, amount: 25 }], index);
    expect(after.ingredients[2]).toEqual({ name: 'Zucker', amount: 25, unit: 'g' });
    expect(recipe.ingredients[2]?.amount).toBe(50);
  });

  it('appends a note to a step that has one with „ · “', () => {
    const after = applyNoteChanges(
      recipe,
      [
        { kind: 'step-note', step: 2, text: '10 Minuten länger' },
        { kind: 'step-note', step: 0, text: 'Kalte Butter' },
      ],
      index,
    );
    expect(after.stepNotes).toEqual([
      { step: 0, text: 'Kalte Butter' },
      { step: 2, text: 'Oberhitze · 10 Minuten länger' },
    ]);
  });

  it('removes ingredients 0 and 2 last, whatever the order in the list', () => {
    const after = applyNoteChanges(
      recipe,
      [
        { kind: 'remove-ingredient', ingredient: 0 },
        { kind: 'amount', ingredient: 1, amount: 2 },
        { kind: 'remove-ingredient', ingredient: 2 },
      ],
      index,
    );
    expect(after.ingredients).toEqual([{ name: 'Äpfel', amount: 2, unit: 'stueck' }]);
  });

  it('adds an ingredient with its food and appends kitchen notes on a new line', () => {
    const after = applyNoteChanges(
      { ...recipe, kitchenNotes: 'Schmeckt warm.' },
      [
        { kind: 'add-ingredient', name: 'Zimt', amount: 1, unit: 'tl' },
        { kind: 'kitchen-note', text: 'Mit Sahne.' },
      ],
      index,
    );
    expect(after.ingredients.at(-1)).toEqual({
      name: 'Zimt',
      amount: 1,
      unit: 'tl',
      foodId: 'zimt',
    });
    expect(after.kitchenNotes).toBe('Schmeckt warm.\nMit Sahne.');
  });
});

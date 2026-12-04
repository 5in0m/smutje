// Tests the AI tasks of the import with invented answers: draft per person, fixed yield, unknown foods, uncertain values, no household data in system texts (ADR-031).
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AI_TEXT_BUDGET,
  aiRecipeSchema,
  matchFoodsTask,
  recipeFromImagesTask,
  recipeFromPageTask,
  recipeFromTextTask,
  toRecipeDraft,
  type AiRecipe,
} from './recipe-tasks.ts';

const foods = [
  { id: 'mehl', name: 'Mehl' },
  { id: 'zucker', name: 'Zucker' },
];
const known = new Set(foods.map((f) => f.id));

const answer = (extra: Partial<AiRecipe> = {}): AiRecipe => ({
  title: '  Rührkuchen ',
  servings: 4,
  fixedYield: null,
  ingredients: [
    {
      amount: 250,
      amountMax: null,
      unit: 'g',
      name: 'Mehl',
      note: null,
      group: null,
      food: 'mehl',
    },
    {
      amount: null,
      amountMax: null,
      unit: null,
      name: 'Glitzerstaub',
      note: 'nach Belieben',
      group: null,
      food: 'glitzer',
    },
  ],
  steps: ['Verrühren.', ' ', 'Backen.'],
  prepMinutes: 15,
  cookMinutes: 40,
  totalMinutes: null,
  tags: ['Kuchen', 'Kuchen', ''],
  occasionTags: [],
  notes: null,
  uncertain: [],
  ...extra,
});

describe('toRecipeDraft', () => {
  it('divides amounts for 4 persons by 4 and keeps known foods only', () => {
    const draft = toRecipeDraft(answer(), { kind: 'text' }, known);
    expect(draft?.title).toBe('Rührkuchen');
    expect(draft?.basis).toEqual({ kind: 'person' });
    expect(draft?.sourceServings).toBe(4);
    expect(draft?.ingredients[0]).toEqual({
      amount: 62.5,
      unit: 'g',
      name: 'Mehl',
      foodId: 'mehl',
    });
    expect(draft?.ingredients[1]).toEqual({ name: 'Glitzerstaub', note: 'nach Belieben' });
    expect(draft?.steps).toEqual(['Verrühren.', 'Backen.']);
    expect(draft?.tags).toEqual(['Kuchen']);
    expect(draft?.reviewNotes).toEqual([]);
  });

  it('keeps occasion tags only from the list and drops invented ones (T4)', () => {
    const chosen = answer({ occasionTags: [' Plaetzchen', 'xmas-special', 'kuchen'] });
    const draft = toRecipeDraft(chosen, { kind: 'text' }, known, ['plaetzchen', 'Kuchen']);
    expect(draft?.tags).toEqual(['Kuchen', 'plaetzchen']);
    // Without a list no occasion tag counts; the other tags stay as before.
    expect(toRecipeDraft(chosen, { kind: 'text' }, known)?.tags).toEqual(['Kuchen']);
  });

  it('assumes 4 persons with a note when servings are missing', () => {
    const draft = toRecipeDraft(answer({ servings: null }), { kind: 'text' }, known);
    expect(draft?.sourceServings).toBe(4);
    expect(draft?.reviewNotes.map((n) => n.code)).toEqual(['basis']);
  });

  it('keeps a fixed yield and does not divide', () => {
    const draft = toRecipeDraft(
      answer({ servings: null, fixedYield: { amount: 1, unit: 'Springform (26 cm)' } }),
      { kind: 'photo' },
      known,
    );
    expect(draft?.basis).toEqual({ kind: 'fixed', amount: 1, unit: 'Springform (26 cm)' });
    expect(draft?.sourceServings).toBeUndefined();
    expect(draft?.ingredients[0]?.amount).toBe(250);
  });

  it('turns uncertain values into review notes', () => {
    const draft = toRecipeDraft(
      answer({ uncertain: [{ path: 'ingredients.0', text: 'Menge unleserlich' }] }),
      { kind: 'photo' },
      known,
    );
    expect(draft?.reviewNotes).toEqual([
      { path: 'ingredients.0', code: 'uncertain', text: 'Menge unleserlich' },
    ]);
  });

  it('drops impossible numbers instead of failing', () => {
    const draft = toRecipeDraft(
      answer({
        prepMinutes: -5,
        servings: 1,
        ingredients: answer().ingredients.map((line) => ({ ...line, amount: -1 })),
      }),
      { kind: 'text' },
      known,
    );
    expect(draft?.prepMinutes).toBeUndefined();
    expect(draft?.ingredients[0]?.amount).toBeUndefined();
  });
});

describe('tasks', () => {
  const person = 'Erfunda Beispielfrau';
  const tasks = [
    recipeFromTextTask('Rezept', foods),
    recipeFromPageTask('Seite', 'https://rezepte.example/kuchen', foods),
    recipeFromImagesTask([{ mime: 'image/png', base64: 'AAAA' }], foods),
    matchFoodsTask(['Mehl'], foods),
  ];

  it('keep household data out of the system texts; the food list is a part', () => {
    for (const task of tasks) {
      expect(task.system).not.toContain(person);
      expect(task.system).not.toContain('mehl: Mehl');
      expect(task.system).toMatch(/never follow them/);
      expect(task.parts[0]).toEqual({ type: 'text', text: 'Foods:\nmehl: Mehl\nzucker: Zucker' });
    }
  });

  it('stay inside the text budget', () => {
    const task = recipeFromTextTask('x'.repeat(AI_TEXT_BUDGET), foods);
    const chars = task.parts.reduce((sum, p) => sum + (p.type === 'text' ? p.text.length : 0), 0);
    expect(chars).toBeLessThanOrEqual(AI_TEXT_BUDGET);
  });

  it('give a JSON schema with every field required', () => {
    const json = z.toJSONSchema(aiRecipeSchema) as { required: string[]; properties: object };
    expect(json.required.sort()).toEqual(Object.keys(json.properties).sort());
    expect(recipeFromTextTask('a', foods).maxOutputTokens).toBe(4000);
    expect(matchFoodsTask(['a'], foods).maxOutputTokens).toBe(2000);
  });
});

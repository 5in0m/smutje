// Tests the differences between two drafts of the same recipe (ADR-031).
import { describe, expect, it } from 'vitest';
import { diffRecipe } from './recipe-diff.ts';
import type { RecipeDraft } from './schema.ts';

const draft: RecipeDraft = {
  title: 'Pfannkuchen',
  basis: { kind: 'person' },
  sourceServings: 2,
  ingredients: [
    { amount: 100, unit: 'g', name: 'Mehl' },
    { amount: 1, unit: 'stueck', name: 'Ei' },
  ],
  steps: ['Verrühren.', 'Ausbacken.'],
  prepMinutes: 10,
  tags: ['Süß'],
  source: { kind: 'link', url: 'https://rezepte.example/pfannkuchen', key: 'k' },
  reviewNotes: [],
};

describe('diffRecipe', () => {
  it('is empty for the same recipe', () => {
    expect(diffRecipe(draft, structuredClone(draft))).toEqual([]);
  });

  it('does not compare the cooking notes (N1)', () => {
    const after = {
      ...structuredClone(draft),
      stepNotes: [{ step: 0, text: 'x' }],
      kitchenNotes: 'y',
    };
    expect(diffRecipe(draft, after)).toEqual([]);
  });

  it('names a changed amount once under ingredients', () => {
    const after = structuredClone(draft);
    after.ingredients[0] = { amount: 120, unit: 'g', name: 'Mehl' };
    expect(diffRecipe(draft, after)).toEqual([
      { field: 'ingredients', before: '100 g Mehl\n1 Stück Ei', after: '120 g Mehl\n1 Stück Ei' },
    ]);
  });

  it('ignores source and review notes', () => {
    const after: RecipeDraft = {
      ...draft,
      source: { kind: 'mela', key: 'anders' },
      reviewNotes: [{ path: 'basis', code: 'basis' }],
    };
    expect(diffRecipe(draft, after)).toEqual([]);
  });

  it('shows times as prep/cook/total and steps separated by a blank line', () => {
    const after = { ...draft, cookMinutes: 5, steps: ['Alles.'] };
    expect(diffRecipe(draft, after)).toEqual([
      { field: 'steps', before: 'Verrühren.\n\nAusbacken.', after: 'Alles.' },
      { field: 'times', before: '10//', after: '10/5/' },
    ]);
  });
});

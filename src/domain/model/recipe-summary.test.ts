// Tests the list entry of a recipe: total time and review note count (ADR-003).
import { describe, expect, it } from 'vitest';
import { toRecipeSummary } from './recipe-summary.ts';
import type { Recipe } from './schema.ts';

const recipe = (extra: Partial<Recipe> = {}): Recipe => ({
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Linsensuppe',
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Linsen' }],
  steps: ['Kochen.'],
  tags: ['suppe'],
  source: { kind: 'editor' },
  reviewNotes: [],
  status: 'approved',
  ...extra,
});

describe('toRecipeSummary', () => {
  it('takes totalMinutes when present', () => {
    expect(toRecipeSummary(recipe({ totalMinutes: 30, prepMinutes: 5 }), 3).totalMinutes).toBe(30);
  });

  it('adds prep and cook minutes otherwise', () => {
    expect(toRecipeSummary(recipe({ prepMinutes: 15, cookMinutes: 25 }), 1).totalMinutes).toBe(40);
  });

  it('leaves the field out without any time', () => {
    expect('totalMinutes' in toRecipeSummary(recipe(), 1)).toBe(false);
  });

  it('counts review notes and carries the version', () => {
    const summary = toRecipeSummary(
      recipe({
        reviewNotes: [
          { path: 'steps.0', code: 'uncertain' },
          { path: 'steps.1', code: 'missing' },
        ],
      }),
      7,
    );
    expect(summary).toMatchObject({ reviewNoteCount: 2, version: 7, id: recipe().id });
  });
});

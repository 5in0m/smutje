// Tests the helpers of the page "Rezept hinzufügen": choices, commit body, corrections, texts (ADR-031).
import { describe, expect, it } from 'vitest';
import { de } from './i18n/de.ts';
import {
  actionOf,
  commitBody,
  errorTexts,
  failureNotice,
  findingText,
  initialChoices,
  missingFoodPaths,
  noteCorrection,
  saveCount,
  sameTextPaths,
  savedRecipeId,
  statusCounts,
  withFood,
  withNewFood,
  type Preview,
  type PreviewItem,
} from './import-preview.ts';

const existingId = '00000000-0000-4000-8000-000000000001';

function item(status: PreviewItem['status'], title = 'Linsensuppe'): PreviewItem {
  return {
    draft: {
      title,
      basis: { kind: 'person' },
      ingredients: [
        { amount: 200, unit: 'g', name: 'Linsen', foodId: 'linsen' },
        { name: 'Testkraut' },
      ],
      steps: ['Kochen.'],
      tags: [],
      source: { kind: 'mela', key: `mela:${title}` },
      reviewNotes: [],
    },
    status,
    ...(status === 'new' ? {} : { existing: { id: existingId, version: 3, status: 'approved' } }),
    diff: [],
    matches: [
      { path: 'ingredients.0', name: 'Linsen', foodId: 'linsen', via: 'rule' },
      { path: 'ingredients.1', name: 'Testkraut', foodId: null, via: null },
    ],
  };
}

const preview = (items: PreviewItem[], failed?: 'no-key'): Preview => ({
  items,
  findings: [],
  ai: { used: false, costMicroUsd: 0, ...(failed === undefined ? {} : { failed }) },
});

describe('choices', () => {
  it('ticks new and changed, keeps changed until "Übernehmen"', () => {
    const items = [item('new'), item('same'), item('changed')];
    const choices = initialChoices(items);
    expect(choices.map((c) => c.selected)).toEqual([true, false, true]);
    expect(
      items.map((it, i) => actionOf(it, choices[i] ?? { selected: false, replace: false })),
    ).toEqual(['create', 'skip', 'skip']);
    expect(saveCount(items, choices)).toBe(1);
    choices[2] = { selected: true, replace: true };
    expect(saveCount(items, choices)).toBe(2);
    choices[0] = { selected: false, replace: false };
    expect(saveCount(items, choices)).toBe(1);
  });

  it('never writes an unchanged recipe', () => {
    expect(actionOf(item('same'), { selected: true, replace: true })).toBe('skip');
  });

  it('counts the states', () => {
    expect(statusCounts([item('new'), item('new'), item('same')])).toEqual({
      new: 2,
      same: 1,
      changed: 0,
    });
  });
});

describe('commitBody', () => {
  it('sends id and version only for a replace', () => {
    const items = [item('new'), item('changed')];
    const body = commitBody(
      items,
      [
        { selected: true, replace: false },
        { selected: true, replace: true },
      ],
      [{ text: 'Testkraut', foodId: 'petersilie' }],
    );
    expect(body.items[0]).toEqual({ draft: items[0]?.draft, action: 'create' });
    expect(body.items[1]).toEqual({
      draft: items[1]?.draft,
      action: 'replace',
      existingId,
      expectedVersion: 3,
    });
    expect(body.corrections).toEqual([{ text: 'Testkraut', foodId: 'petersilie' }]);
  });
});

describe('food corrections', () => {
  it('sets and removes the food of one ingredient', () => {
    const set = withFood(item('new'), 'ingredients.1', 'petersilie');
    expect(set.draft.ingredients[1]).toEqual({ name: 'Testkraut', foodId: 'petersilie' });
    expect(set.matches[1]).toMatchObject({ foodId: 'petersilie', via: null });
    expect(set.draft.ingredients[0]).toEqual(item('new').draft.ingredients[0]);
    const none = withFood(set, 'ingredients.0', null);
    expect(none.draft.ingredients[0]).toEqual({ amount: 200, unit: 'g', name: 'Linsen' });
    expect(none.matches[0]).toMatchObject({ foodId: null, via: null });
  });

  it('remembers the last choice per name and forgets it on "Keine Zuordnung"', () => {
    let list = noteCorrection([], 'Testkraut', 'petersilie');
    list = noteCorrection(list, 'Linsen', 'linsen');
    list = noteCorrection(list, ' testkraut ', 'dill');
    expect(list).toEqual([
      { text: 'Linsen', foodId: 'linsen' },
      { text: 'testkraut', foodId: 'dill' },
    ]);
    expect(noteCorrection(list, 'Linsen', null)).toEqual([{ text: 'testkraut', foodId: 'dill' }]);
  });
});

describe('new foods and "Nie zuordnen"', () => {
  it('adds a new food sorted by name', () => {
    const foods = [
      { id: 'apfel', name: 'Apfel' },
      { id: 'zucker', name: 'Zucker' },
    ];
    expect(withNewFood(foods, { id: 'buchweizenmehl', name: 'Buchweizenmehl' })).toEqual([
      { id: 'apfel', name: 'Apfel' },
      { id: 'buchweizenmehl', name: 'Buchweizenmehl' },
      { id: 'zucker', name: 'Zucker' },
    ]);
  });

  it('finds the same text in every recipe of the preview', () => {
    expect(sameTextPaths([item('new'), item('new', 'Eintopf')], ' testkraut ')).toEqual([
      { index: 0, path: 'ingredients.1' },
      { index: 1, path: 'ingredients.1' },
    ]);
  });

  it('finds ingredients whose food is gone', () => {
    expect(missingFoodPaths([item('new')], new Set(['petersilie']))).toEqual([
      { index: 0, path: 'ingredients.0' },
    ]);
    expect(missingFoodPaths([item('new')], new Set(['linsen']))).toEqual([]);
  });
});

describe('texts', () => {
  it('names the problem of the source', () => {
    const f = (code: string, level: 'error' | 'warning' = 'error') => ({ level, path: '', code });
    expect(findingText(f('bad-url'), 'link')).toBe(de.import.errors['bad-url']);
    expect(findingText(f('too-many-redirects'), 'link')).toBe(de.import.errors.fetch);
    expect(findingText(f('invalid-json'), 'file')).toBe(de.import.errors['bad-file']);
    expect(findingText(f('invalid-json'), 'text')).toBe(de.findings.other);
    expect(findingText(f('too-many'), 'file')).toBe(de.import.errors['too-large']);
    expect(
      errorTexts([f('timeout'), f('http'), f('bad-image'), f('skipped', 'warning')], 'link'),
    ).toEqual([de.import.errors.fetch, de.import.errors['bad-image']]);
  });

  it('notes when the AI could not read the source', () => {
    expect(failureNotice(preview([], 'no-key'), 'photo')).toBe(de.import.photoFailed);
    const failed = item('new');
    failed.draft.reviewNotes = [{ path: '', code: 'ai-failed' }];
    expect(failureNotice(preview([failed], 'no-key'), 'text')).toBe(de.import.aiFailedSaved);
    expect(failureNotice(preview([item('new')]), 'file')).toBeUndefined();
  });

  it('finds the one new recipe by title', () => {
    const before = new Set(['a']);
    const after = [
      { id: 'a', title: 'Suppe' },
      { id: 'b', title: 'Suppe' },
      { id: 'c', title: 'Kuchen' },
    ];
    expect(savedRecipeId(before, after, 'Suppe')).toBe('b');
    expect(savedRecipeId(before, after, 'Brot')).toBeUndefined();
    expect(savedRecipeId(new Set(), after, 'Suppe')).toBeUndefined();
  });
});

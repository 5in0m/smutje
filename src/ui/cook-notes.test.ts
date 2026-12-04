// Tests the cards of „Nach dem Kochen notieren“: amounts for the household, notes before and after, accepted changes only (N2).
import { describe, expect, it } from 'vitest';
import type { RecipeDraft } from '../domain/model/schema.ts';
import { acceptedChanges, changeCards, displayFactor, EMPTY } from './cook-notes.ts';
import { de } from './i18n/de.ts';

const recipe: RecipeDraft = {
  title: 'Erfundener Apfelkuchen',
  basis: { kind: 'person' },
  ingredients: [
    { name: 'Mehl', amount: 100, unit: 'g' },
    { name: 'Zucker', amount: 50, amountMax: 60, unit: 'g' },
  ],
  steps: ['Rühren.', 'Backen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  stepNotes: [{ step: 1, text: 'Oberhitze' }],
};

const scaling = { linearUpTo: 4, extraPersonFactor: 0.5 };

describe('displayFactor', () => {
  it('is the household for a recipe per person and 1 for a fixed yield', () => {
    expect(displayFactor(recipe, { householdPersons: 4, scaling })).toBe(4);
    const fixed: RecipeDraft = { ...recipe, basis: { kind: 'fixed', amount: 1, unit: 'Form' } };
    expect(displayFactor(fixed, { householdPersons: 4, scaling })).toBe(1);
  });
});

describe('changeCards', () => {
  it('shows each change before and after, amounts for 4 persons', () => {
    const cards = changeCards(
      [
        { kind: 'amount', ingredient: 1, amount: 25, why: 'Die Hälfte reicht.' },
        { kind: 'remove-ingredient', ingredient: 0 },
        { kind: 'add-ingredient', name: 'Zimt', amount: 0.25, unit: 'tl' },
        { kind: 'step-note', step: 1, text: '10 Minuten länger' },
        { kind: 'step-note', step: 0, text: 'Kalte Butter' },
        { kind: 'kitchen-note', text: 'Mit Sahne.' },
      ],
      recipe,
      4,
    );
    expect(cards).toEqual([
      {
        label: de.cookNotes.kind.amount,
        before: '200–240 g Zucker',
        after: '100 g Zucker',
        why: 'Die Hälfte reicht.',
      },
      { label: de.cookNotes.kind.remove, before: '400 g Mehl', after: EMPTY },
      { label: de.cookNotes.kind.add, before: EMPTY, after: '1 TL Zimt' },
      { label: 'Notiz zu Schritt 2', before: 'Oberhitze', after: 'Oberhitze · 10 Minuten länger' },
      { label: 'Notiz zu Schritt 1', before: EMPTY, after: 'Kalte Butter' },
      { label: de.cookNotes.kind.kitchenNote, before: EMPTY, after: 'Mit Sahne.' },
    ]);
  });
});

describe('acceptedChanges', () => {
  it('keeps only the accepted ones, in order', () => {
    const changes = [
      { kind: 'kitchen-note', text: 'a' },
      { kind: 'kitchen-note', text: 'b' },
      { kind: 'kitchen-note', text: 'c' },
    ] as const;
    expect(acceptedChanges(changes, ['accepted', 'rejected', 'accepted'])).toEqual([
      changes[0],
      changes[2],
    ]);
    expect(acceptedChanges(changes, ['open', 'open', 'open'])).toEqual([]);
  });
});

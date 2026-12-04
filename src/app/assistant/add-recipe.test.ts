// Tests a recipe from an external AI against a real store: saved for review with foods matched, known the second time, failed with paths (ADR-036).
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocumentStore } from '../../domain/ports.ts';
import { importStore, testContext } from '../import-test-support.ts';
import { readAllRecipes } from '../recipes.ts';
import { addRecipeFromAssistant } from './add-recipe.ts';

const soup = {
  title: 'Testsuppe',
  basis: { kind: 'person' },
  ingredients: [
    { amount: 200, unit: 'ml', name: 'Vollmilch' },
    { amount: 1, unit: 'stueck', name: 'Zwiebel' },
  ],
  steps: ['Alles kochen.'],
  tags: ['Suppe'],
};

let store: DocumentStore;
const recipes = () => readAllRecipes(store).recipes.map((entry) => entry.recipe);

beforeEach(() => {
  ({ store } = importStore());
});

describe('addRecipeFromAssistant', () => {
  it('saves a recipe for review, even when it claims to be approved', async () => {
    const answer = await addRecipeFromAssistant(
      store,
      testContext('00000000-0000-4000-8000-0000000000aa'),
      { ...soup, id: '00000000-0000-4000-8000-0000000000ff', status: 'approved' },
    );
    expect(answer).toEqual({
      status: 'saved',
      recipeId: '00000000-0000-4000-8000-000000000001',
      title: 'Testsuppe',
      message: 'Gespeichert: Testsuppe. Es wartet in Smutje unter „Zu prüfen“.',
    });
    expect(recipes()).toMatchObject([
      { id: answer.recipeId, title: 'Testsuppe', status: 'review' },
    ]);
  });

  it('matches the foods of the ingredients', async () => {
    await addRecipeFromAssistant(store, testContext(), soup);
    expect(recipes()[0]?.ingredients[0]).toMatchObject({ name: 'Vollmilch', foodId: 'milch' });
  });

  it('knows the same recipe the second time and writes nothing', async () => {
    const first = await addRecipeFromAssistant(store, testContext(), soup);
    const before = store.lastSeq();
    expect(await addRecipeFromAssistant(store, testContext(), soup)).toEqual({
      status: 'known',
      recipeId: first.recipeId,
      title: 'Testsuppe',
      message: 'Schon in Smutje: Testsuppe.',
    });
    expect(store.lastSeq()).toBe(before);
  });

  it('names the path of what does not fit and writes nothing', async () => {
    const noTitle = { ...soup, title: undefined };
    const before = store.lastSeq();
    expect(await addRecipeFromAssistant(store, testContext(), noTitle)).toEqual({
      status: 'failed',
      recipeId: null,
      title: null,
      message: 'Nicht gespeichert: title',
    });
    expect(await addRecipeFromAssistant(store, testContext(), 'Suppe')).toMatchObject({
      status: 'failed',
      message: 'Nicht gespeichert: (Rezept)',
    });
    expect(store.lastSeq()).toBe(before);
  });
});

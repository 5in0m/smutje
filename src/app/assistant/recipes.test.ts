// Tests the recipe views for an external AI on an in-memory database: filters, order, season, nothing private (ADR-036).
import { beforeEach, describe, expect, it } from 'vitest';
import { foodCatalog } from '../../domain/foods/catalog.de.ts';
import type { RecipeDraft } from '../../domain/model/schema.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { createDocumentStore } from '../../storage/sqlite/document-store.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import type { CommandContext } from '../context.ts';
import { seedFoods } from '../foods.ts';
import { createRecipe } from '../recipes.ts';
import { getRecipeForAssistant, searchRecipesForAssistant } from './recipes.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = '2026-11-25';

const draft = (
  title: string,
  ingredient: string,
  extra: Partial<RecipeDraft> = {},
): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 100, unit: 'g', name: ingredient }],
  steps: ['Alles kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  ...extra,
});

let store: DocumentStore;
const ids: Record<string, string> = {};

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  let next = 0;
  const ctx: CommandContext = {
    by: 'crew',
    now: '2026-11-19T10:00:00.000Z',
    newId: () => id((next += 1)),
  };
  seedFoods(store, ctx, foodCatalog);
  const add = (recipe: RecipeDraft, status?: 'review'): void => {
    const result = createRecipe(store, ctx, recipe, status);
    if (!result.ok) throw new Error(JSON.stringify(result));
    ids[recipe.title] = result.value.id;
  };
  add(draft('Spargelsalat', 'Spargel', { tags: ['Frühling'], prepMinutes: 20 }));
  add(
    draft('Kürbissuppe', 'Kürbis', {
      tags: ['Suppe', 'Herbst'],
      totalMinutes: 45,
      reviewNotes: [{ code: 'uncertain', path: 'ingredients.0', text: 'Menge geraten' }],
      kitchenNotes: 'Mit Ingwer.',
    }),
    'review',
  );
  add(draft('Linsentopf', 'Linsen', { tags: ['Eintopf'] }));
});

describe('searchRecipesForAssistant', () => {
  it('finds by text in the title, case does not matter', () => {
    const answer = searchRecipesForAssistant(store, { query: 'kürbis' }, TODAY);
    expect(answer.recipes.map((r) => r.title)).toEqual(['Kürbissuppe']);
    expect(answer.recipes[0]).toEqual({
      id: ids['Kürbissuppe'],
      title: 'Kürbissuppe',
      tags: ['Suppe', 'Herbst'],
      minutes: 45,
      status: 'review',
      inSeason: true,
    });
  });

  it('finds by text in a tag and by tag', () => {
    const byText = searchRecipesForAssistant(store, { query: 'TOPF' }, TODAY);
    expect(byText.recipes.map((r) => r.title)).toEqual(['Linsentopf']);
    const byTag = searchRecipesForAssistant(store, { tag: 'suppe' }, TODAY);
    expect(byTag.recipes.map((r) => r.title)).toEqual(['Kürbissuppe']);
  });

  it('finds by food', () => {
    const answer = searchRecipesForAssistant(store, { foodId: 'spargel' }, TODAY);
    expect(answer.recipes.map((r) => r.title)).toEqual(['Spargelsalat']);
  });

  it('finds what is in season on a given day', () => {
    const answer = searchRecipesForAssistant(store, { inSeasonOn: '2026-05-10' }, TODAY);
    expect(answer.recipes.map((r) => r.title)).toEqual(['Spargelsalat']);
  });

  it('sorts by title without input, minutes from preparation and cooking', () => {
    const answer = searchRecipesForAssistant(store, {}, TODAY);
    expect(answer.recipes.map((r) => r.title)).toEqual([
      'Kürbissuppe',
      'Linsentopf',
      'Spargelsalat',
    ]);
    expect(answer.recipes.map((r) => r.minutes)).toEqual([45, null, 20]);
    expect(answer.total).toBe(3);
  });

  it('cuts at the limit and still counts all', () => {
    const answer = searchRecipesForAssistant(store, { limit: 1 }, TODAY);
    expect(answer.recipes).toHaveLength(1);
    expect(answer.total).toBe(3);
  });
});

describe('getRecipeForAssistant', () => {
  it('gives the recipe without review hints', () => {
    const recipe = getRecipeForAssistant(store, ids['Kürbissuppe'] ?? '');
    expect(recipe).toMatchObject({ title: 'Kürbissuppe', reviewNotes: [], status: 'review' });
    expect(JSON.stringify(recipe)).not.toContain('Menge geraten');
    // Who wrote it stays in Smutje.
    const search = searchRecipesForAssistant(store, {}, TODAY);
    expect(JSON.stringify([recipe, search])).not.toContain('crew');
  });

  it('answers not-found for an unknown id', () => {
    expect(getRecipeForAssistant(store, id(999))).toBe('not-found');
  });
});

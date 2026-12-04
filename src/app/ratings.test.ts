// Tests the ratings on an in-memory database: set, change, delete, validation, favorites, and the ratings that go with a deleted recipe or person (M2, P9).
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { createAccountStore } from '../storage/sqlite/account-store.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPerson, deletePerson, getPerson } from './people.ts';
import {
  favoriteRecipes,
  listRatings,
  recipeRatings,
  setRating,
  toggleFavorite,
  type SetRatingInput,
} from './ratings.ts';
import { createRecipe, deleteRecipe, getRecipe } from './recipes.ts';
import { undoTx } from './undo.ts';
import type { AccountStore } from '../domain/ports.ts';

const T0 = '2026-11-24T10:00:00.000Z';

let store: DocumentStore;
let accounts: AccountStore;
let ctx: CommandContext;
let lotte: string;
let ben: string;
let soup: string;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(5)) });
  accounts = createAccountStore(db);
  let ids = 0;
  ctx = {
    by: 'crew',
    now: T0,
    newId: () => `00000000-0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`,
  };
  const person = (name: string): string => {
    const made = createPerson(store, ctx, { name });
    if (!made.ok) throw new Error(made.reason);
    return made.value.id;
  };
  lotte = person('Lotte');
  ben = person('Ben');
  const recipe = createRecipe(store, ctx, {
    title: 'Linsensuppe',
    basis: { kind: 'person' },
    ingredients: [{ amount: 100, unit: 'g', name: 'Linsen' }],
    steps: ['Kochen.'],
    tags: [],
    source: { kind: 'editor' },
    reviewNotes: [],
  });
  if (!recipe.ok) throw new Error(recipe.reason);
  soup = recipe.value.id;
});

const input = (extra: Partial<SetRatingInput> = {}): SetRatingInput => ({
  personId: lotte,
  recipeId: soup,
  stars: 3,
  minDays: null,
  version: null,
  ...extra,
});

function set(extra: Partial<SetRatingInput> = {}): { version: number | null; tx: number | null } {
  const result = setRating(store, ctx, input(extra));
  if (!result.ok) throw new Error(result.reason);
  return result.value;
}

describe('rating.set', () => {
  it('creates a rating with stars and a distance', () => {
    const { version } = set({ stars: 2, minDays: 10 });
    expect(version).toBe(1);
    const [entry] = listRatings(store, { recipeId: soup });
    expect(entry?.rating).toMatchObject({ personId: lotte, recipeId: soup, stars: 2, minDays: 10 });
  });

  it('changes the same rating for the same pair on a second set', () => {
    const first = set({ stars: 1 });
    const second = set({ stars: 3, version: first.version });
    expect(second.version).toBe(2);
    const entries = listRatings(store, { recipeId: soup });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.rating.stars).toBe(3);
  });

  it('keeps one rating per person', () => {
    set();
    set({ personId: ben, stars: 1 });
    expect(listRatings(store, { recipeId: soup })).toHaveLength(2);
    expect(listRatings(store, { personIds: [ben] })).toHaveLength(1);
    expect(listRatings(store, { personIds: [] })).toHaveLength(0);
  });

  it('deletes the rating when both values are null, and undo brings it back', () => {
    const first = set();
    const removed = setRating(store, ctx, input({ stars: null, version: first.version }));
    expect(removed).toEqual({
      ok: true,
      value: { version: null, tx: expect.any(Number) as number },
    });
    expect(listRatings(store, {})).toHaveLength(0);
    if (!removed.ok || removed.value.tx === null) throw new Error('no tx');
    expect(undoTx(store, ctx, removed.value.tx).ok).toBe(true);
    expect(listRatings(store, {})).toHaveLength(1);
  });

  it('writes nothing when there is nothing to delete', () => {
    expect(setRating(store, ctx, input({ stars: null }))).toEqual({
      ok: true,
      value: { version: null, tx: null },
    });
  });

  it('refuses minDays 400 and stars 4 with a finding', () => {
    for (const extra of [{ minDays: 400 }, { stars: 4 }]) {
      const result = setRating(store, ctx, input(extra));
      expect(result.ok).toBe(false);
      if (!result.ok && result.reason === 'invalid') {
        expect(result.findings.length).toBeGreaterThan(0);
      }
    }
    expect(listRatings(store, {})).toHaveLength(0);
  });

  it('accepts a distance of 0 without stars', () => {
    expect(set({ stars: null, minDays: 0 }).version).toBe(1);
  });

  it('reports an unknown person and an unknown recipe', () => {
    const missing = '00000000-0000-4000-8000-0000000fffff';
    const result = setRating(store, ctx, input({ personId: missing, recipeId: missing }));
    expect(result).toMatchObject({
      ok: false,
      reason: 'invalid',
      findings: [{ code: 'unknown-person' }, { code: 'unknown-recipe' }],
    });
  });

  it('reports a conflict for a wrong or missing version', () => {
    const first = set();
    expect(setRating(store, ctx, input({ version: null })).ok).toBe(false);
    const stale = setRating(store, ctx, input({ stars: 2, version: (first.version ?? 0) + 5 }));
    expect(stale).toMatchObject({ ok: false, reason: 'conflict', actualVersion: 1 });
  });
});

describe('person.toggle-favorite', () => {
  it('adds the recipe to the favorites of the person and removes it again', () => {
    const version = getPerson(store, lotte)?.version ?? 0;
    const on = toggleFavorite(store, ctx, { personId: lotte, recipeId: soup, version });
    expect(on).toMatchObject({ ok: true, value: { favorite: true, version: version + 1 } });
    expect(getPerson(store, lotte)?.person.favorites).toEqual([soup]);
    expect(recipeRatings(store, soup)?.people.find((p) => p.id === lotte)?.favorite).toBe(true);
    const off = toggleFavorite(store, ctx, {
      personId: lotte,
      recipeId: soup,
      version: version + 1,
    });
    expect(off).toMatchObject({ ok: true, value: { favorite: false } });
    expect(getPerson(store, lotte)?.person.favorites).toEqual([]);
  });

  it('knows no person or recipe that is missing, and conflicts on an old version', () => {
    const missing = '00000000-0000-4000-8000-0000000fffff';
    expect(toggleFavorite(store, ctx, { personId: missing, recipeId: soup, version: 1 })).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(toggleFavorite(store, ctx, { personId: lotte, recipeId: missing, version: 1 })).toEqual({
      ok: false,
      reason: 'not-found',
    });
    expect(
      toggleFavorite(store, ctx, { personId: lotte, recipeId: soup, version: 9 }),
    ).toMatchObject({ ok: false, reason: 'conflict' });
  });
});

describe('recipeRatings', () => {
  it('lists the people by name with their ratings, and nothing for an unknown recipe', () => {
    set({ personId: ben, stars: 1 });
    const view = recipeRatings(store, soup);
    expect(view?.people.map((p) => p.name)).toEqual(['Ben', 'Lotte']);
    expect(view?.ratings).toHaveLength(1);
    expect(recipeRatings(store, 'nope')).toBeUndefined();
  });
});

describe('delete takes the ratings along', () => {
  it('deletes the ratings of a recipe with it, and undo restores both', () => {
    set();
    set({ personId: ben, stars: 2 });
    const version = getRecipe(store, soup)?.version ?? 0;
    const deleted = deleteRecipe(store, ctx, soup, version);
    if (!deleted.ok) throw new Error(deleted.reason);
    expect(listRatings(store, {})).toHaveLength(0);
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(listRatings(store, { recipeId: soup })).toHaveLength(2);
    expect(getRecipe(store, soup)).toBeDefined();
  });

  it('deletes the ratings of a person with it, and undo restores them', () => {
    set();
    set({ personId: ben, stars: 2 });
    const version = getPerson(store, ben)?.version ?? 0;
    const deleted = deletePerson(store, accounts, ctx, ben, version);
    if (!deleted.ok) throw new Error(deleted.reason);
    expect(listRatings(store, {}).map((e) => e.rating.personId)).toEqual([lotte]);
    expect(undoTx(store, ctx, deleted.value.tx).ok).toBe(true);
    expect(listRatings(store, {})).toHaveLength(2);
  });
});

describe('favoriteRecipes', () => {
  const makeRecipe = (title: string): string => {
    const made = createRecipe(store, ctx, {
      title,
      basis: { kind: 'person' },
      ingredients: [{ amount: 1, unit: 'g', name: 'Salz' }],
      steps: ['Kochen.'],
      tags: [],
      source: { kind: 'editor' },
      reviewNotes: [],
    });
    if (!made.ok) throw new Error(made.reason);
    return made.value.id;
  };
  const heart = (personId: string, recipeId: string): void => {
    const version = getPerson(store, personId)?.version ?? 0;
    const result = toggleFavorite(store, ctx, { personId, recipeId, version });
    if (!result.ok) throw new Error(result.reason);
  };

  it('lists who loves a recipe by heart or three stars, one entry per person', () => {
    const second = makeRecipe('Eintopf');
    heart(lotte, soup);
    set({ personId: ben, stars: 3 });
    set({ personId: ben, recipeId: second, stars: 2 });
    expect(favoriteRecipes(store)).toEqual({
      recipes: [
        {
          recipeId: soup,
          people: [
            { id: ben, name: 'Ben', heart: false, threeStars: true },
            { id: lotte, name: 'Lotte', heart: true, threeStars: false },
          ],
        },
      ],
    });
  });

  it('gives a person with a heart and three stars both flags once', () => {
    heart(lotte, soup);
    set({ personId: lotte, stars: 3 });
    expect(favoriteRecipes(store).recipes).toEqual([
      { recipeId: soup, people: [{ id: lotte, name: 'Lotte', heart: true, threeStars: true }] },
    ]);
  });

  it('leaves out a heart on a recipe that no longer exists', () => {
    const gone = makeRecipe('Weg');
    heart(lotte, gone);
    const version = getRecipe(store, gone)?.version ?? 0;
    const deleted = deleteRecipe(store, ctx, gone, version);
    if (!deleted.ok) throw new Error(deleted.reason);
    expect(favoriteRecipes(store)).toEqual({ recipes: [] });
  });
});

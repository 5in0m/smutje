// Use cases of the ratings: stars and minimum distance of a person for a recipe, favorite recipes; deleting a recipe or a person takes their ratings along (M2, P9, ADR-007).
import type {
  FavoritePerson,
  FavoritesResponse,
  RatingEntry,
  RecipeRatingsResponse,
} from '../domain/contract/ratings.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import {
  MAX_RATINGS,
  personSchema,
  ratingSchema,
  type Person,
  type Rating,
} from '../domain/model/schema.ts';
import type { DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';

const MAX_FAVORITES = 500; // `favorites` of `personSchema`

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Every valid rating that matches the filter, by id; a filter without `personIds` takes every person. */
export function listRatings(
  store: DocumentStore,
  filter: { recipeId?: string; personIds?: readonly string[] },
): RatingEntry[] {
  const persons = filter.personIds === undefined ? undefined : new Set(filter.personIds);
  const found: RatingEntry[] = [];
  for (const doc of store.list('rating')) {
    const parsed = ratingSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    const rating = parsed.data;
    if (filter.recipeId !== undefined && rating.recipeId !== filter.recipeId) continue;
    if (persons !== undefined && !persons.has(rating.personId)) continue;
    found.push({ rating, version: doc.version });
  }
  return found.sort((a, b) => compareText(a.rating.id, b.rating.id));
}

/** Delete operations for the ratings of a recipe or of a person; they join the command that deletes it. */
export function ratingDeleteOps(
  store: DocumentStore,
  by: { recipeId: string } | { personId: string },
): WriteOp[] {
  return store
    .list('rating')
    .filter((doc) => {
      const parsed = ratingSchema.safeParse(doc.data);
      if (!parsed.success) return false;
      return 'recipeId' in by
        ? parsed.data.recipeId === by.recipeId
        : parsed.data.personId === by.personId;
    })
    .map((doc) => ({ type: 'delete', kind: 'rating', id: doc.id, expectedVersion: doc.version }));
}

function readPerson(
  store: DocumentStore,
  id: string,
): { person: Person; version: number } | undefined {
  const doc = store.get('person', id);
  const parsed = personSchema.safeParse(doc?.data);
  return doc !== undefined && parsed.success
    ? { person: parsed.data, version: doc.version }
    : undefined;
}

/** The people by name with a flag for the favorite, and the ratings of one recipe; `undefined` for an unknown recipe. */
export function recipeRatings(
  store: DocumentStore,
  recipeId: string,
): RecipeRatingsResponse | undefined {
  if (store.get('recipe', recipeId) === undefined) return undefined;
  const people: RecipeRatingsResponse['people'] = [];
  for (const doc of store.list('person')) {
    const parsed = personSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    const { id, name, favorites } = parsed.data;
    people.push({ id, name, favorite: favorites.includes(recipeId), personVersion: doc.version });
  }
  people.sort((a, b) => a.name.localeCompare(b.name, 'de') || compareText(a.id, b.id));
  return { people, ratings: listRatings(store, { recipeId }) };
}

/**
 * Who loves which recipe: a heart in `favorites` of a person, or three stars from them. Only recipes that
 * exist and have at least one such person; a person once per recipe with both flags.
 */
export function favoriteRecipes(store: DocumentStore): FavoritesResponse {
  const byRecipe = new Map<string, Map<string, FavoritePerson>>();
  const flag = (recipeId: string, id: string, name: string, key: 'heart' | 'threeStars'): void => {
    const people = byRecipe.get(recipeId) ?? new Map<string, FavoritePerson>();
    const entry = people.get(id) ?? { id, name, heart: false, threeStars: false };
    entry[key] = true;
    people.set(id, entry);
    byRecipe.set(recipeId, people);
  };
  const names = new Map<string, string>();
  for (const doc of store.list('person')) {
    const parsed = personSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    names.set(parsed.data.id, parsed.data.name);
    for (const recipeId of parsed.data.favorites) {
      flag(recipeId, parsed.data.id, parsed.data.name, 'heart');
    }
  }
  for (const { rating } of listRatings(store, {})) {
    const name = names.get(rating.personId);
    if (rating.stars === 3 && name !== undefined) {
      flag(rating.recipeId, rating.personId, name, 'threeStars');
    }
  }
  const recipes: FavoritesResponse['recipes'] = [];
  for (const [recipeId, found] of byRecipe) {
    if (store.get('recipe', recipeId) === undefined) continue;
    const people = [...found.values()].sort(
      (a, b) => a.name.localeCompare(b.name, 'de') || compareText(a.id, b.id),
    );
    recipes.push({ recipeId, people });
  }
  return { recipes: recipes.sort((a, b) => compareText(a.recipeId, b.recipeId)) };
}

export interface SetRatingInput {
  personId: string;
  recipeId: string;
  stars: number | null;
  minDays: number | null;
  version: number | null;
}

/**
 * Command `rating.set`: one rating per person and recipe. Both values `null` delete it. `version` is
 * the stored one, or `null` for the first rating of the pair.
 */
export function setRating(
  store: DocumentStore,
  ctx: CommandContext,
  input: SetRatingInput,
): CommandResult<{ version: number | null; tx: number | null }> {
  const findings: Finding[] = [];
  if (store.get('person', input.personId) === undefined) {
    findings.push({ level: 'error', path: 'personId', code: 'unknown-person' });
  }
  if (store.get('recipe', input.recipeId) === undefined) {
    findings.push({ level: 'error', path: 'recipeId', code: 'unknown-recipe' });
  }
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };

  const existing = listRatings(store, {
    recipeId: input.recipeId,
    personIds: [input.personId],
  })[0];
  const meta = { command: 'rating.set', by: ctx.by, at: ctx.now };

  if (input.stars === null && input.minDays === null) {
    if (existing === undefined) return { ok: true, value: { version: null, tx: null } };
    const result = store.write(meta, [
      {
        type: 'delete',
        kind: 'rating',
        id: existing.rating.id,
        expectedVersion: input.version ?? 0,
      },
    ]);
    if (!result.ok) return conflictOf(result);
    return { ok: true, value: { version: null, tx: result.tx } };
  }

  if (existing === undefined && store.list('rating').length >= MAX_RATINGS) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: '', code: 'too-many', params: { limit: MAX_RATINGS } }],
    };
  }
  const candidate = {
    id: existing?.rating.id ?? ctx.newId(),
    personId: input.personId,
    recipeId: input.recipeId,
    ...(input.stars === null ? {} : { stars: input.stars }),
    ...(input.minDays === null ? {} : { minDays: input.minDays }),
  };
  const checked = validate(ratingSchema, candidate);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const rating: Rating = checked.value;
  const result = store.write(meta, [
    { type: 'put', kind: 'rating', id: rating.id, expectedVersion: input.version, data: rating },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** Command `person.toggle-favorite`: adds the recipe to `favorites` of the person, or removes it. */
export function toggleFavorite(
  store: DocumentStore,
  ctx: CommandContext,
  input: { personId: string; recipeId: string; version: number },
): CommandResult<{ version: number; tx: number; favorite: boolean }> {
  const current = readPerson(store, input.personId);
  if (current === undefined || store.get('recipe', input.recipeId) === undefined) {
    return { ok: false, reason: 'not-found' };
  }
  const { favorites } = current.person;
  const favorite = !favorites.includes(input.recipeId);
  if (favorite && favorites.length >= MAX_FAVORITES) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: '', code: 'too-many', params: { limit: MAX_FAVORITES } }],
    };
  }
  const next = favorite
    ? [...favorites, input.recipeId]
    : favorites.filter((id) => id !== input.recipeId);
  const result = store.write({ command: 'person.toggle-favorite', by: ctx.by, at: ctx.now }, [
    {
      type: 'put',
      kind: 'person',
      id: input.personId,
      expectedVersion: input.version,
      data: { ...current.person, favorites: next },
    },
  ]);
  if (!result.ok) return conflictOf(result);
  return {
    ok: true,
    value: { version: result.documents[0]?.version ?? 0, tx: result.tx, favorite },
  };
}

// Request and answer formats of the ratings of a recipe by the people of the household (M2, P9).
import { z } from 'zod';
import { idSchema, MAX_RATINGS, ratingSchema } from '../model/schema.ts';

const version = z.number().int().min(1);
const tx = z.number().int().min(1);

/** `stars` and `minDays` are checked against `ratingSchema` by the command, so that a bad value becomes a finding. */
export const setRatingRequest = z.strictObject({
  stars: z.number().int().nullable(),
  minDays: z.number().int().nullable(),
  /** The version of the stored rating, or `null` for the first one of this pair. */
  version: version.nullable(),
});
export type SetRatingRequest = z.infer<typeof setRatingRequest>;
/** Both `null` after a delete (or when nothing was there to delete). */
export const setRatingResponse = z.strictObject({ version: version.nullable(), tx: tx.nullable() });

export const ratingEntry = z.strictObject({ rating: ratingSchema, version });
export type RatingEntry = z.infer<typeof ratingEntry>;

export const ratingPerson = z.strictObject({
  id: idSchema,
  name: z.string(),
  favorite: z.boolean(),
  personVersion: version,
});
export type RatingPerson = z.infer<typeof ratingPerson>;

export const recipeRatingsResponse = z.strictObject({
  people: z.array(ratingPerson),
  ratings: z.array(ratingEntry).max(MAX_RATINGS),
});
export type RecipeRatingsResponse = z.infer<typeof recipeRatingsResponse>;

export const toggleFavoriteRequest = z.strictObject({ version });
export const toggleFavoriteResponse = z.strictObject({ version, tx, favorite: z.boolean() });

/** A person who loves a recipe: a heart on it, three stars for it, or both (U6). */
export const favoritePerson = z.strictObject({
  id: idSchema,
  name: z.string(),
  heart: z.boolean(),
  threeStars: z.boolean(),
});
export type FavoritePerson = z.infer<typeof favoritePerson>;

export const favoritesResponse = z.strictObject({
  recipes: z
    .array(z.strictObject({ recipeId: idSchema, people: z.array(favoritePerson).min(1).max(50) }))
    .max(5000),
});
export type FavoritesResponse = z.infer<typeof favoritesResponse>;

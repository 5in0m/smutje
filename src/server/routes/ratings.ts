// Ratings over HTTP: the people and ratings of a recipe, who loves which recipe, set a rating, toggle a favorite; every route needs a session (M2, P9, ADR-007).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import { favoriteRecipes, recipeRatings, setRating, toggleFavorite } from '../../app/ratings.ts';
import { setRatingRequest, toggleFavoriteRequest } from '../../domain/contract/ratings.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

/** 200 with the value, or the error of the command. */
function answer<T>(result: CommandResult<T>): ApiResponse {
  if (result.ok) return { status: 200, body: result.value };
  if (result.reason === 'not-found') return notFound;
  if (result.reason === 'conflict') {
    return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
  }
  return { status: 422, body: { error: 'invalid', findings: result.findings } };
}

export function ratingRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  const command =
    <S extends z.ZodType | undefined>(
      schema: S,
      run: (
        ctx: CommandContext,
        body: S extends z.ZodType ? z.infer<S> : undefined,
        request: ApiRequest,
      ) => ApiResponse,
    ) =>
    (request: ApiRequest): ApiResponse => {
      if (request.session === undefined) return unauthorized;
      const parsed = schema === undefined ? undefined : schema.safeParse(request.body);
      if (parsed !== undefined && !parsed.success) return badRequest;
      const body = (parsed === undefined ? undefined : parsed.data) as S extends z.ZodType
        ? z.infer<S>
        : undefined;
      return run({ by: request.session.accountId, now: now(), newId }, body, request);
    };

  const param = (request: ApiRequest, name: string): string => request.params[name] ?? '';

  return [
    {
      method: 'GET',
      pattern: '/api/favorites',
      handler: command(undefined, () => ({ status: 200, body: favoriteRecipes(documents) })),
    },
    {
      method: 'GET',
      pattern: '/api/recipes/:id/ratings',
      handler: command(undefined, (_ctx, _body, request) => {
        const found = recipeRatings(documents, param(request, 'id'));
        return found === undefined ? notFound : { status: 200, body: found };
      }),
    },
    {
      method: 'PUT',
      pattern: '/api/recipes/:id/ratings/:personId',
      handler: command(setRatingRequest, (ctx, body, request) =>
        answer(
          setRating(documents, ctx, {
            ...body,
            recipeId: param(request, 'id'),
            personId: param(request, 'personId'),
          }),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/people/:id/favorites/:recipeId',
      handler: command(toggleFavoriteRequest, (ctx, body, request) =>
        answer(
          toggleFavorite(documents, ctx, {
            personId: param(request, 'id'),
            recipeId: param(request, 'recipeId'),
            version: body.version,
          }),
        ),
      ),
    },
  ];
}

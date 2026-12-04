// Foods over HTTP: list, read, show the default, change, reset to the default, create, delete, forget a learned spelling, suggest details by AI, "Noch zuordnen", "Zuordnung nachholen" (admin only); every route needs a session (ARCHITECTURE.md §5, ADR-022, ADR-031).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import {
  createFood,
  defaultFood,
  deleteFood,
  forgetLearned,
  getFood,
  listFoods,
  resetFood,
  updateFood,
} from '../../app/foods.ts';
import { suggestFood, suggestFoodExtras, suggestFoodNutrients } from '../../app/food-suggest.ts';
import { backfillFoods, previewBackfill } from '../../app/food-backfill.ts';
import { assignUnassigned, listUnassigned } from '../../app/food-unassigned.ts';
import {
  assignFoodRequest,
  backfillRequest,
  createFoodRequest,
  foodExtrasRequest,
  foodSuggestRequest,
  forgetLearnedRequest,
  resetFoodRequest,
  updateFoodRequest,
} from '../../domain/contract/foods.ts';
import { slugSchema } from '../../domain/model/schema.ts';
import type { AiClient, AiUsageStore, DocumentStore } from '../../domain/ports.ts';
import { requireAdmin } from '../auth/admin.ts';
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

export function foodRoutes(options: {
  documents: DocumentStore;
  aiUsage: AiUsageStore;
  aiClient: AiClient;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store, aiUsage: usage, aiClient: client } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  /** Runs a command for the account of the session; an id that is no slug is unknown. */
  const command =
    (run: (ctx: CommandContext, id: string, request: ApiRequest) => ApiResponse) =>
    (request: ApiRequest): ApiResponse => {
      if (request.session === undefined) return unauthorized;
      const id = slugSchema.safeParse(request.params['id']);
      if (!id.success) return notFound;
      return run({ by: request.session.accountId, now: now(), newId }, id.data, request);
    };

  /** Checks the body against the request schema before the command runs. */
  const withBody =
    <S extends z.ZodType>(
      schema: S,
      run: (ctx: CommandContext, id: string, body: z.infer<S>) => ApiResponse,
    ) =>
    (ctx: CommandContext, id: string, request: ApiRequest): ApiResponse => {
      const parsed = schema.safeParse(request.body);
      return parsed.success ? run(ctx, id, parsed.data) : badRequest;
    };

  return [
    {
      method: 'POST',
      pattern: '/api/foods',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = createFoodRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const ctx = { by: request.session.accountId, now: now(), newId };
        const result = createFood(store, ctx, parsed.data);
        return result.ok ? { status: 201, body: result.value } : answer(result);
      },
    },
    {
      method: 'POST',
      pattern: '/api/foods/suggest',
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = foodSuggestRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const result = await suggestFood({ store, usage, client, now: now() }, parsed.data.name);
        return { status: 200, body: result };
      },
    },
    {
      method: 'POST',
      pattern: '/api/foods/suggest-extras',
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = foodExtrasRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const { name, aisle } = parsed.data;
        const result = await suggestFoodExtras({ store, usage, client, now: now() }, name, aisle);
        return { status: 200, body: result };
      },
    },
    {
      method: 'POST',
      pattern: '/api/foods/suggest-nutrients',
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = foodExtrasRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const { name, aisle } = parsed.data;
        const result = await suggestFoodNutrients(
          { store, usage, client, now: now() },
          name,
          aisle,
        );
        return { status: 200, body: result };
      },
    },
    {
      method: 'GET',
      pattern: '/api/foods/unassigned',
      handler: (request) =>
        request.session === undefined
          ? unauthorized
          : { status: 200, body: { items: listUnassigned(store) } },
    },
    {
      method: 'POST',
      pattern: '/api/foods/assign',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = assignFoodRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const ctx = { by: request.session.accountId, now: now(), newId };
        return answer(assignUnassigned(store, ctx, parsed.data));
      },
    },
    {
      method: 'GET',
      pattern: '/api/foods/backfill',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        return requireAdmin(request) ?? { status: 200, body: previewBackfill(store) };
      },
    },
    {
      method: 'POST',
      pattern: '/api/foods/backfill',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const refused = requireAdmin(request);
        if (refused !== undefined) return refused;
        if (!backfillRequest.safeParse(request.body).success) return badRequest;
        return answer(backfillFoods(store, { by: request.session.accountId, now: now(), newId }));
      },
    },
    {
      method: 'GET',
      pattern: '/api/foods/reassign',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        return requireAdmin(request) ?? { status: 200, body: previewBackfill(store, 'all') };
      },
    },
    {
      method: 'POST',
      pattern: '/api/foods/reassign',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const refused = requireAdmin(request);
        if (refused !== undefined) return refused;
        if (!backfillRequest.safeParse(request.body).success) return badRequest;
        return answer(
          backfillFoods(store, { by: request.session.accountId, now: now(), newId }, 'all'),
        );
      },
    },
    {
      method: 'GET',
      pattern: '/api/foods',
      handler: (request) =>
        request.session === undefined ? unauthorized : { status: 200, body: listFoods(store) },
    },
    {
      method: 'GET',
      pattern: '/api/foods/:id',
      handler: command((_ctx, id) => {
        const found = getFood(store, id);
        return found === undefined ? notFound : { status: 200, body: found };
      }),
    },
    {
      method: 'GET',
      pattern: '/api/foods/:id/default',
      handler: command((_ctx, id) => {
        const food = defaultFood(id);
        return food === undefined ? notFound : { status: 200, body: { food } };
      }),
    },
    {
      method: 'PUT',
      pattern: '/api/foods/:id',
      handler: command(
        withBody(updateFoodRequest, (ctx, id, body) =>
          answer(updateFood(store, ctx, id, body.version, body.food)),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/foods/:id/reset',
      handler: command(
        withBody(resetFoodRequest, (ctx, id, body) =>
          answer(resetFood(store, ctx, id, body.version)),
        ),
      ),
    },
    {
      method: 'DELETE',
      pattern: '/api/foods/:id',
      // The router reads no body of a DELETE: the version is a query parameter, as for recipes.
      handler: command((ctx, id, request) => {
        const raw = request.query.get('version');
        const version = raw !== null && /^[0-9]+$/.test(raw) ? Number(raw) : 0;
        return version < 1 ? badRequest : answer(deleteFood(store, ctx, id, version));
      }),
    },
    {
      method: 'POST',
      pattern: '/api/foods/:id/forget',
      handler: command(
        withBody(forgetLearnedRequest, (ctx, id, body) =>
          answer(forgetLearned(store, ctx, id, body.text, body.version)),
        ),
      ),
    },
  ];
}

// Recipes, review, undo, changes and settings over HTTP, „Gekocht“ for a recipe not on the plan; every route needs a session (ARCHITECTURE.md §5, ADR-003, ADR-010, ADR-045).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { changesSince } from '../../app/changes.ts';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import { cookNow, previewRecipeCooking } from '../../app/cooking.ts';
import { prepareNow } from '../../app/prepared.ts';
import {
  approveAllWithoutNotes,
  approveRecipe,
  createRecipe,
  deleteRecipe,
  getRecipe,
  listRecipes,
  setRecipeNotes,
  updateRecipe,
} from '../../app/recipes.ts';
import { getSettings } from '../../app/settings.ts';
import { undoTx } from '../../app/undo.ts';
import { cookNowRequest, prepareNowRequest } from '../../domain/contract/cooking.ts';
import {
  approveRequest,
  createRecipeRequest,
  setNotesRequest,
  undoRequest,
  updateRecipeRequest,
} from '../../domain/contract/recipes.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';
import { parseIndexes } from './plan.ts';

const WHOLE = /^(0|[1-9][0-9]{0,14})$/;
const DECIMAL = /^[0-9]{1,3}(\.[0-9]{1,4})?$/;
const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

/** A whole number from a query parameter, or `undefined`. */
function wholeNumber(value: string | null): number | undefined {
  return value !== null && WHOLE.test(value) ? Number(value) : undefined;
}

/** A number from a query parameter within `[min, max]`, or `undefined`. */
function numberIn(value: string | null, min: number, max: number): number | undefined {
  if (value === null || !DECIMAL.test(value)) return undefined;
  const number = Number(value);
  return number >= min && number <= max ? number : undefined;
}

/** 200 (or `status`) with the value, or the error of the command. */
function answer<T>(result: CommandResult<T>, status = 200): ApiResponse {
  if (result.ok) return { status, body: result.value };
  if (result.reason === 'not-found') return notFound;
  if (result.reason === 'conflict') {
    return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
  }
  return { status: 422, body: { error: 'invalid', findings: result.findings } };
}

export function recipeRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  /** Runs a command for the account of the session. */
  const command =
    (run: (ctx: CommandContext, request: ApiRequest) => ApiResponse) =>
    (request: ApiRequest): ApiResponse =>
      request.session === undefined
        ? unauthorized
        : run({ by: request.session.accountId, now: now(), newId }, request);

  /** Checks the body against the request schema before the command runs. */
  const withBody =
    <S extends z.ZodType>(
      schema: S,
      run: (ctx: CommandContext, body: z.infer<S>, request: ApiRequest) => ApiResponse,
    ) =>
    (ctx: CommandContext, request: ApiRequest): ApiResponse => {
      const parsed = schema.safeParse(request.body);
      return parsed.success ? run(ctx, parsed.data, request) : badRequest;
    };

  const id = (request: ApiRequest): string => request.params['id'] ?? '';

  return [
    {
      method: 'GET',
      pattern: '/api/recipes',
      handler: command(() => ({ status: 200, body: listRecipes(store) })),
    },
    {
      method: 'GET',
      pattern: '/api/recipes/:id',
      handler: command((_ctx, request) => {
        const found = getRecipe(store, id(request));
        return found === undefined ? notFound : { status: 200, body: found };
      }),
    },
    {
      method: 'POST',
      pattern: '/api/recipes',
      handler: command(
        withBody(createRecipeRequest, (ctx, body) =>
          answer(createRecipe(store, ctx, body.recipe, body.status, body.corrections), 201),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/recipes/:id',
      handler: command(
        withBody(updateRecipeRequest, (ctx, body, request) =>
          answer(
            updateRecipe(store, ctx, id(request), body.version, body.recipe, body.corrections),
          ),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/recipes/:id/notes',
      handler: command(
        withBody(setNotesRequest, (ctx, body, request) =>
          answer(setRecipeNotes(store, ctx, id(request), body)),
        ),
      ),
    },
    {
      method: 'DELETE',
      pattern: '/api/recipes/:id',
      handler: command((ctx, request) => {
        const version = wholeNumber(request.query.get('version'));
        if (version === undefined || version < 1) {
          return { status: 400, body: { error: 'version' } };
        }
        return answer(deleteRecipe(store, ctx, id(request), version));
      }),
    },
    {
      method: 'GET',
      pattern: '/api/recipes/:id/cooking',
      handler: command((_ctx, request) => {
        const persons = wholeNumber(request.query.get('personen'));
        if (persons === undefined || persons < 1 || persons > 100) {
          return { status: 400, body: { error: 'personen' } };
        }
        const rawMultiple = request.query.get('vielfaches');
        const multiple = rawMultiple === null ? undefined : numberIn(rawMultiple, 0.25, 20);
        if (rawMultiple !== null && multiple === undefined) {
          return { status: 400, body: { error: 'vielfaches' } };
        }
        const only = parseIndexes(request.query.get('zutaten'));
        if (only === 'bad') return { status: 400, body: { error: 'zutaten' } };
        const preview = previewRecipeCooking(store, id(request), { persons, multiple, only });
        return preview === undefined ? notFound : { status: 200, body: preview };
      }),
    },
    {
      method: 'POST',
      pattern: '/api/recipes/:id/cooked',
      handler: command(
        withBody(cookNowRequest, (ctx, body, request) =>
          answer(cookNow(store, ctx, id(request), body), 201),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/recipes/:id/prepared',
      handler: command(
        withBody(prepareNowRequest, (ctx, body, request) =>
          answer(prepareNow(store, ctx, id(request), body), 201),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/recipes/:id/approve',
      handler: command(
        withBody(approveRequest, (ctx, body, request) =>
          answer(approveRecipe(store, ctx, id(request), body.version)),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/review/approve-clean',
      handler: command((ctx) => answer(approveAllWithoutNotes(store, ctx))),
    },
    {
      method: 'POST',
      pattern: '/api/undo',
      handler: command(withBody(undoRequest, (ctx, body) => answer(undoTx(store, ctx, body.tx)))),
    },
    {
      method: 'GET',
      pattern: '/api/changes',
      handler: command((_ctx, request) => {
        const since = request.query.get('since');
        const seq = since === null ? 0 : wholeNumber(since);
        return seq === undefined ? badRequest : { status: 200, body: changesSince(store, seq) };
      }),
    },
    {
      method: 'GET',
      pattern: '/api/settings',
      handler: command(() => ({ status: 200, body: { settings: getSettings(store) } })),
    },
  ];
}

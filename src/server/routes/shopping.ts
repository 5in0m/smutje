// The shopping list over HTTP: preview, create, refresh (can change the range, E18), add a line, set a product, remove an own line (E15), set the amount of an open line (E17, E22), send status events; every route needs a session (ARCHITECTURE.md §5, ADR-007, ADR-013, ADR-017).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import { sendShoppingEvents } from '../../app/shopping-events.ts';
import {
  addShoppingLine,
  removeShoppingLine,
  setShoppingLineAmount,
  setShoppingLineProduct,
} from '../../app/shopping-lines.ts';
import {
  createShoppingList,
  previewShoppingList,
  refreshShoppingList,
} from '../../app/shopping.ts';
import {
  addLineRequest,
  createListRequest,
  previewRequest,
  refreshListRequest,
  removeLineRequest,
  sendEventsRequest,
  setLineAmountRequest,
  setLineProductRequest,
} from '../../domain/contract/shopping.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

/** 200 (or `status`) with the value, or the error of the command. */
function answer<T>(result: CommandResult<T>, status = 200): ApiResponse {
  if (result.ok) return { status, body: result.value };
  if (result.reason === 'not-found') return notFound;
  if (result.reason === 'conflict') {
    return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
  }
  return { status: 422, body: { error: 'invalid', findings: result.findings } };
}

export function shoppingRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
  /** Called after a list was made, renewed or lost an own line (T9, E15: a run of the Google Tasks sync). */
  afterListChange?: () => void;
}): Route[] {
  const { documents: store } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  /** Checks the body against the request schema, then runs the command for the account of the session. */
  const command =
    <S extends z.ZodType>(
      schema: S,
      run: (ctx: CommandContext, body: z.infer<S>, request: ApiRequest) => ApiResponse,
    ) =>
    (request: ApiRequest): ApiResponse => {
      if (request.session === undefined) return unauthorized;
      const parsed = schema.safeParse(request.body);
      if (!parsed.success) return badRequest;
      return run({ by: request.session.accountId, now: now(), newId }, parsed.data, request);
    };

  const id = (request: ApiRequest): string => request.params['id'] ?? '';

  return [
    {
      method: 'POST',
      pattern: '/api/shopping/preview',
      handler: command(previewRequest, (_ctx, body) => ({
        status: 200,
        body: previewShoppingList(store, body),
      })),
    },
    {
      method: 'POST',
      pattern: '/api/shopping/lists',
      handler: command(createListRequest, (ctx, body) => {
        const result = createShoppingList(store, ctx, body);
        if (result.ok) options.afterListChange?.();
        return answer(result, 201);
      }),
    },
    {
      method: 'POST',
      pattern: '/api/shopping/lists/:id/refresh',
      handler: command(refreshListRequest, (ctx, body, request) => {
        const result = refreshShoppingList(
          store,
          ctx,
          id(request),
          body.version,
          body.from === undefined || body.to === undefined
            ? undefined
            : { from: body.from, to: body.to },
        );
        if (result.ok) options.afterListChange?.();
        return answer(result);
      }),
    },
    {
      method: 'POST',
      pattern: '/api/shopping/lists/:id/lines',
      handler: command(addLineRequest, (ctx, body, request) =>
        answer(addShoppingLine(store, ctx, id(request), body)),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/shopping/lists/:id/lines/product',
      handler: command(setLineProductRequest, (ctx, body, request) =>
        answer(setShoppingLineProduct(store, ctx, id(request), body)),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/shopping/lists/:id/lines/remove',
      handler: command(removeLineRequest, (ctx, body, request) => {
        const result = removeShoppingLine(store, ctx, id(request), body);
        if (result.ok) options.afterListChange?.();
        return answer(result);
      }),
    },
    {
      method: 'POST',
      pattern: '/api/shopping/lists/:id/lines/amount',
      handler: command(setLineAmountRequest, (ctx, body, request) => {
        const result = setShoppingLineAmount(store, ctx, id(request), body);
        if (result.ok) options.afterListChange?.();
        return answer(result);
      }),
    },
    {
      method: 'POST',
      pattern: '/api/shopping/events',
      handler: command(sendEventsRequest, (ctx, body) =>
        answer(sendShoppingEvents(store, ctx, body.events)),
      ),
    },
  ];
}

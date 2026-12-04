// The pantry over HTTP: list, create, change, delete, merge, and free text with preview and commit; every route needs a session (ARCHITECTURE.md §5, ADR-011).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import { consumePantryItem } from '../../app/consume.ts';
import {
  createPantryItem,
  deletePantryItem,
  listPantry,
  mergePantry,
  updatePantryItem,
} from '../../app/pantry.ts';
import { resetPantry } from '../../app/pantry-reset.ts';
import { commitPantryText, previewPantryText } from '../../app/pantry-text.ts';
import { consumeRequest } from '../../domain/contract/consume.ts';
import {
  createPantryRequest,
  mergePantryRequest,
  pantryResetRequest,
  pantryTextCommitRequest,
  pantryTextPreviewRequest,
  updatePantryRequest,
} from '../../domain/contract/pantry.ts';
import type { AiClient, AiUsageStore, DocumentStore } from '../../domain/ports.ts';
import { requireAdmin } from '../auth/admin.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const WHOLE = /^(0|[1-9][0-9]{0,14})$/;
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

export function pantryRoutes(options: {
  documents: DocumentStore;
  aiUsage: AiUsageStore;
  aiClient: AiClient;
  now?: () => string;
  newId?: () => string;
  log?: (line: string) => void;
}): Route[] {
  const { documents: store, aiUsage: usage, aiClient: client } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;
  const log = options.log ?? console.log;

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
      pattern: '/api/pantry',
      handler: command(() => ({ status: 200, body: listPantry(store) })),
    },
    {
      method: 'POST',
      pattern: '/api/pantry',
      handler: command(
        withBody(createPantryRequest, (ctx, body) =>
          answer(createPantryItem(store, ctx, body.item), 201),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/pantry/text/preview',
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = pantryTextPreviewRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const at = now();
        // The server's date is "today" for the best-before dates; only `server` reads the clock.
        const preview = await previewPantryText(
          { store, usage, client, now: at },
          parsed.data.text,
          at.slice(0, 10),
        );
        return { status: 200, body: preview };
      },
    },
    {
      method: 'POST',
      pattern: '/api/pantry/text/commit',
      handler: command(
        withBody(pantryTextCommitRequest, (ctx, body) =>
          answer(commitPantryText(store, ctx, body)),
        ),
      ),
    },
    {
      // Only admin with a cookie (G3); the log names the mode and the counts, never an entry.
      method: 'POST',
      pattern: '/api/pantry/reset',
      handler: (request) => {
        const refused = requireAdmin(request);
        if (refused !== undefined || request.session === undefined) return refused ?? unauthorized;
        const parsed = pantryResetRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const result = resetPantry(
          store,
          { by: request.session.accountId, now: now(), newId },
          parsed.data.mode,
        );
        log(
          `pantry reset mode=${parsed.data.mode} items=${String(result.items)} purchases=${String(result.purchases)} waste=${String(result.waste)}`,
        );
        return { status: 200, body: result };
      },
    },
    {
      method: 'POST',
      pattern: '/api/pantry/merge',
      handler: command(
        withBody(mergePantryRequest, (ctx, body) => {
          const result = mergePantry(store, ctx, body.locationId);
          if (!result.ok && result.reason === 'nothing') {
            return { status: 409, body: { error: 'nothing' } };
          }
          return answer(result);
        }),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/pantry/:id/consume',
      handler: command(
        withBody(consumeRequest, (ctx, body, request) =>
          answer(consumePantryItem(store, ctx, id(request), body)),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/pantry/:id',
      handler: command(
        withBody(updatePantryRequest, (ctx, body, request) =>
          answer(updatePantryItem(store, ctx, id(request), body.version, body.item)),
        ),
      ),
    },
    {
      method: 'DELETE',
      pattern: '/api/pantry/:id',
      handler: command((ctx, request) => {
        const raw = request.query.get('version');
        const version = raw !== null && WHOLE.test(raw) ? Number(raw) : 0;
        if (version < 1) return { status: 400, body: { error: 'version' } };
        return answer(deletePantryItem(store, ctx, id(request), version));
      }),
    },
  ];
}

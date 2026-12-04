// The week plan over HTTP: list a range, create, change (also move), delete, „Gekocht“ with proposal (also for the ticked ingredients only), „Gekocht zurücknehmen“, suggestions for a place; every route needs a session (ARCHITECTURE.md §5, ADR-007, ADR-011, ADR-018, ADR-045).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import { markCooked, markUncooked, previewCooking } from '../../app/cooking.ts';
import { markPrepared, markUnprepared } from '../../app/prepared.ts';
import { createPlanEntry, deletePlanEntry, listPlan, updatePlanEntry } from '../../app/plan.ts';
import { suggestForSlot } from '../../app/suggest.ts';
import {
  cookedRequest,
  preparedRequest,
  uncookedRequest,
  unpreparedRequest,
} from '../../domain/contract/cooking.ts';
import { createPlanRequest, updatePlanRequest } from '../../domain/contract/plan.ts';
import { suggestRequest } from '../../domain/contract/suggest.ts';
import { localDateSchema } from '../../domain/model/schema.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const WHOLE = /^(0|[1-9][0-9]{0,14})$/;
const INDEX = /^(0|[1-9][0-9]?|1[0-9]{2})$/;
const MAX_INDEXES = 200;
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

/** `?zutaten=0,2,5`: indexes into the ingredients (0–199, at most 200); none → `undefined`, empty → none ticked (ADR-045). */
export function parseIndexes(raw: string | null): ReadonlySet<number> | undefined | 'bad' {
  if (raw === null) return undefined;
  if (raw === '') return new Set();
  const parts = raw.split(',');
  if (parts.length > MAX_INDEXES || !parts.every((part) => INDEX.test(part))) return 'bad';
  return new Set(parts.map(Number));
}

export function planRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
  today?: () => string;
}): Route[] {
  const { documents: store } = options;
  const today = options.today ?? (() => now().slice(0, 10));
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
      method: 'POST',
      pattern: '/api/plan/suggest',
      handler: command(
        withBody(suggestRequest, (_ctx, body) => answer(suggestForSlot(store, body, today()))),
      ),
    },
    {
      method: 'GET',
      pattern: '/api/plan',
      handler: command((_ctx, request) => {
        const from = localDateSchema.safeParse(request.query.get('from'));
        const rawTo = request.query.get('to');
        const to = rawTo === null ? undefined : localDateSchema.safeParse(rawTo);
        if (!from.success || (to !== undefined && !to.success)) {
          return { status: 400, body: { error: 'range' } };
        }
        return { status: 200, body: listPlan(store, { from: from.data, to: to?.data }) };
      }),
    },
    {
      method: 'POST',
      pattern: '/api/plan',
      handler: command(
        withBody(createPlanRequest, (ctx, body) =>
          answer(createPlanEntry(store, ctx, body.entry), 201),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/plan/:id',
      handler: command(
        withBody(updatePlanRequest, (ctx, body, request) =>
          answer(updatePlanEntry(store, ctx, id(request), body.version, body.entry)),
        ),
      ),
    },
    {
      method: 'DELETE',
      pattern: '/api/plan/:id',
      handler: command((ctx, request) => {
        const raw = request.query.get('version');
        const version = raw !== null && WHOLE.test(raw) ? Number(raw) : 0;
        if (version < 1) return { status: 400, body: { error: 'version' } };
        return answer(deletePlanEntry(store, ctx, id(request), version));
      }),
    },
    {
      method: 'GET',
      pattern: '/api/plan/:id/cooking',
      handler: command((_ctx, request) => {
        const only = parseIndexes(request.query.get('zutaten'));
        if (only === 'bad') return { status: 400, body: { error: 'zutaten' } };
        const preview = previewCooking(store, id(request), only);
        return preview === undefined ? notFound : { status: 200, body: preview };
      }),
    },
    {
      method: 'POST',
      pattern: '/api/plan/:id/cooked',
      handler: command(
        withBody(cookedRequest, (ctx, body, request) =>
          answer(markCooked(store, ctx, id(request), body)),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/plan/:id/uncooked',
      handler: command(
        withBody(uncookedRequest, (ctx, body, request) =>
          answer(markUncooked(store, ctx, id(request), body)),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/plan/:id/prepared',
      handler: command(
        withBody(preparedRequest, (ctx, body, request) =>
          answer(markPrepared(store, ctx, id(request), body)),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/plan/:id/unprepared',
      handler: command(
        withBody(unpreparedRequest, (ctx, body, request) =>
          answer(markUnprepared(store, ctx, id(request), body)),
        ),
      ),
    },
  ];
}

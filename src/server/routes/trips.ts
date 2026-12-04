// Shopping trips over HTTP: list, create, change, delete, skip one date; every route needs a session (T1, P13, ADR-007).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import { createTrip, deleteTrip, listTrips, skipTrip, updateTrip } from '../../app/trips.ts';
import {
  createTripRequest,
  skipTripRequest,
  updateTripRequest,
} from '../../domain/contract/trips.ts';
import type { DocumentStore } from '../../domain/ports.ts';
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

export function tripRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents } = options;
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
      pattern: '/api/trips',
      handler: command(() => ({ status: 200, body: listTrips(documents) })),
    },
    {
      method: 'POST',
      pattern: '/api/trips',
      handler: command(
        withBody(createTripRequest, (ctx, body) =>
          answer(createTrip(documents, ctx, body.trip), 201),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/trips/:id',
      handler: command(
        withBody(updateTripRequest, (ctx, body, request) =>
          answer(updateTrip(documents, ctx, id(request), body.version, body.trip)),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/trips/:id/skip',
      handler: command(
        withBody(skipTripRequest, (ctx, body, request) =>
          answer(skipTrip(documents, ctx, id(request), body.version, body.date)),
        ),
      ),
    },
    {
      method: 'DELETE',
      pattern: '/api/trips/:id',
      handler: command((ctx, request) => {
        const raw = request.query.get('version');
        const version = raw !== null && WHOLE.test(raw) ? Number(raw) : 0;
        if (version < 1) return { status: 400, body: { error: 'version' } };
        return answer(deleteTrip(documents, ctx, id(request), version));
      }),
    },
  ];
}

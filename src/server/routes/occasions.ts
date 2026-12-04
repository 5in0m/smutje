// Own special days and a person's birthday over HTTP: list, create, change, delete, set the birthday; every route needs a session, every account may (T3, P13, ADR-007, ADR-024).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import {
  createOccasion,
  deleteOccasion,
  listOccasions,
  setBirthday,
  updateOccasion,
} from '../../app/occasions.ts';
import {
  createOccasionRequest,
  setBirthdayRequest,
  updateOccasionRequest,
} from '../../domain/contract/occasions.ts';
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

export function occasionRoutes(options: {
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
      pattern: '/api/occasions',
      handler: command(() => ({ status: 200, body: listOccasions(documents) })),
    },
    {
      method: 'POST',
      pattern: '/api/occasions',
      handler: command(
        withBody(createOccasionRequest, (ctx, body) =>
          answer(createOccasion(documents, ctx, body.occasion), 201),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/occasions/:id',
      handler: command(
        withBody(updateOccasionRequest, (ctx, body, request) =>
          answer(updateOccasion(documents, ctx, id(request), body.version, body.occasion)),
        ),
      ),
    },
    {
      method: 'DELETE',
      pattern: '/api/occasions/:id',
      handler: command((ctx, request) => {
        const raw = request.query.get('version');
        const version = raw !== null && WHOLE.test(raw) ? Number(raw) : 0;
        if (version < 1) return { status: 400, body: { error: 'version' } };
        return answer(deleteOccasion(documents, ctx, id(request), version));
      }),
    },
    {
      method: 'PUT',
      pattern: '/api/people/:id/birthday',
      handler: command(
        withBody(setBirthdayRequest, (ctx, body, request) =>
          answer(setBirthday(documents, ctx, id(request), body)),
        ),
      ),
    },
  ];
}

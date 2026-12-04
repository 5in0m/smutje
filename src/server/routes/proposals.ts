// Plan proposals over HTTP: „Planen lassen“, „Umplanen“ (M5), list, preview, apply (stored or handed in), discard; every route needs a session, every account may use them (P9, ADR-019).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CommandResult } from '../../app/command-result.ts';
import type { CommandContext } from '../../app/context.ts';
import { applyProposal } from '../../app/proposal-apply.ts';
import {
  createPlanProposal,
  discardProposal,
  listProposals,
  previewProposal,
} from '../../app/proposals.ts';
import { replanEntry } from '../../app/replan.ts';
import {
  applyDirectRequest,
  applyStoredRequest,
  createProposalRequest,
} from '../../domain/contract/proposals.ts';
import { replanRequest } from '../../domain/contract/replan.ts';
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

export function proposalRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
  today?: () => string;
}): Route[] {
  const { documents: store } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const today = options.today ?? (() => now().slice(0, 10));
  const newId = options.newId ?? randomUUID;

  const command =
    (run: (ctx: CommandContext, request: ApiRequest) => ApiResponse) =>
    (request: ApiRequest): ApiResponse =>
      request.session === undefined
        ? unauthorized
        : run({ by: request.session.accountId, now: now(), newId }, request);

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
      pattern: '/api/plan/proposals',
      handler: command(
        withBody(createProposalRequest, (ctx, body) =>
          answer(createPlanProposal(store, ctx, body, today()), 201),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/plan/:id/replan',
      handler: command(
        withBody(replanRequest, (_ctx, body, request) =>
          answer(replanEntry(store, id(request), body, today())),
        ),
      ),
    },
    {
      method: 'GET',
      pattern: '/api/plan/proposals',
      handler: command((ctx) => ({
        status: 200,
        body: { proposals: listProposals(store, ctx.now) },
      })),
    },
    {
      method: 'POST',
      pattern: '/api/plan/proposals/apply',
      handler: command(
        withBody(applyDirectRequest, (ctx, body) =>
          answer(applyProposal(store, ctx, { id: null, ...body }, today())),
        ),
      ),
    },
    {
      method: 'GET',
      pattern: '/api/plan/proposals/:id',
      handler: command((_ctx, request) => {
        const preview = previewProposal(store, id(request), today());
        return preview === undefined ? notFound : { status: 200, body: preview };
      }),
    },
    {
      method: 'POST',
      pattern: '/api/plan/proposals/:id/apply',
      handler: command(
        withBody(applyStoredRequest, (ctx, body, request) =>
          answer(applyProposal(store, ctx, { id: id(request), accept: body.accept }, today())),
        ),
      ),
    },
    {
      method: 'DELETE',
      pattern: '/api/plan/proposals/:id',
      handler: command((ctx, request) => {
        const raw = request.query.get('version');
        const version = raw !== null && WHOLE.test(raw) ? Number(raw) : 0;
        if (version < 1) return { status: 400, body: { error: 'version' } };
        return answer(discardProposal(store, ctx, id(request), version));
      }),
    },
  ];
}

// AI status for every account; AI settings, budget, „Planen mit KI“ and connection test only for admin; answers never carry the key (ADR-029).
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { connectionTestTask, runAiTask } from '../../app/ai.ts';
import {
  deleteAiKey,
  getAiConfig,
  getAiStatus,
  refreshAiModels,
  setAiBudget,
  setAiEndpoint,
  setAiKey,
  setAiModel,
  setAiPlanning,
  type AiCommandResult,
} from '../../app/ai-config.ts';
import type { CommandContext } from '../../app/context.ts';
import {
  aiBudgetRequest,
  aiEndpointRequest,
  aiKeyRequest,
  aiModelRequest,
  aiPlanningRequest,
} from '../../domain/contract/ai.ts';
import type { AiClient, AiUsageStore, DocumentStore, Role } from '../../domain/ports.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const forbidden: ApiResponse = { status: 403, body: { error: 'forbidden' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };

export function aiRoutes(options: {
  documents: DocumentStore;
  aiUsage: AiUsageStore;
  aiClient: AiClient;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store, aiUsage: usage, aiClient: client } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  const config = (at: string): ApiResponse => ({
    status: 200,
    body: getAiConfig(store, usage, at),
  });

  /** The settings after the command, or its error; findings never contain the input. */
  function answer(result: AiCommandResult<unknown>, at: string): ApiResponse {
    if (result.ok) return config(at);
    if (result.reason === 'forbidden') return forbidden;
    if (result.reason === 'not-found') return notFound;
    if (result.reason === 'conflict') {
      return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
    }
    return { status: 422, body: { error: 'invalid', findings: result.findings } };
  }

  /** Session required; admin required, checked before the body. */
  const admin =
    (
      run: (
        ctx: CommandContext,
        role: Role,
        request: ApiRequest,
      ) => Promise<ApiResponse> | ApiResponse,
    ) =>
    (request: ApiRequest): Promise<ApiResponse> | ApiResponse => {
      if (request.session === undefined) return unauthorized;
      if (request.session.role !== 'admin') return forbidden;
      return run(
        { by: request.session.accountId, now: now(), newId },
        request.session.role,
        request,
      );
    };

  const withBody =
    <S extends z.ZodType>(
      schema: S,
      run: (ctx: CommandContext, role: Role, body: z.infer<S>) => ApiResponse,
    ) =>
    (ctx: CommandContext, role: Role, request: ApiRequest): ApiResponse => {
      const parsed = schema.safeParse(request.body);
      return parsed.success ? run(ctx, role, parsed.data) : badRequest;
    };

  return [
    {
      method: 'GET',
      pattern: '/api/ai/status',
      handler: (request) =>
        request.session === undefined
          ? unauthorized
          : { status: 200, body: getAiStatus(store, usage, now()) },
    },
    {
      method: 'GET',
      pattern: '/api/ai/config',
      handler: admin((ctx) => config(ctx.now)),
    },
    {
      method: 'PUT',
      pattern: '/api/ai/endpoint',
      handler: admin(
        withBody(aiEndpointRequest, (ctx, role, body) =>
          answer(setAiEndpoint(store, ctx, role, body), ctx.now),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/ai/key',
      handler: admin(
        withBody(aiKeyRequest, (ctx, role, body) =>
          answer(setAiKey(store, ctx, role, body), ctx.now),
        ),
      ),
    },
    {
      method: 'DELETE',
      pattern: '/api/ai/key',
      handler: admin((ctx, role) => answer(deleteAiKey(store, ctx, role), ctx.now)),
    },
    {
      method: 'POST',
      pattern: '/api/ai/models/refresh',
      handler: admin(async (ctx, role) =>
        answer(await refreshAiModels(store, client, ctx, role), now()),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/ai/model',
      handler: admin(
        withBody(aiModelRequest, (ctx, role, body) =>
          answer(setAiModel(store, ctx, role, body), ctx.now),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/ai/budget',
      handler: admin(
        withBody(aiBudgetRequest, (ctx, role, body) =>
          answer(setAiBudget(store, ctx, role, body), ctx.now),
        ),
      ),
    },
    {
      method: 'PUT',
      pattern: '/api/ai/planning',
      handler: admin(
        withBody(aiPlanningRequest, (ctx, role, body) =>
          answer(setAiPlanning(store, ctx, role, body), ctx.now),
        ),
      ),
    },
    {
      method: 'POST',
      pattern: '/api/ai/test',
      handler: admin(async (ctx) => {
        const outcome = await runAiTask({ store, usage, client, now: ctx.now }, connectionTestTask);
        return {
          status: 200,
          body: outcome.ok ? { ok: true } : { ok: false, reason: outcome.reason },
        };
      }),
    },
  ];
}

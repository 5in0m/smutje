// Endpoint of the MCP access `POST /api/mcp`: only with a key, limits per key, one log line per call without content (ADR-036, ADR-032).
import { randomUUID } from 'node:crypto';
import { getSettings } from '../../app/settings.ts';
import { assistantAreas } from '../../domain/assistant/areas.ts';
import { RPC, rpcError, type RpcRequest } from '../../domain/assistant/jsonrpc.ts';
import { TOOL_SPECS } from '../../domain/assistant/tools.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiResponse, Route } from '../http/router.ts';
import { selectEra } from '../mcp/era.ts';
import {
  handleMcp,
  parseRpc,
  toolErrorAnswer,
  type McpAnswer,
  type McpContext,
} from '../mcp/handler.ts';
import { createRateLimit, type KeyRateLimit } from '../mcp/rate-limit.ts';

export const MCP_MAX_BODY_BYTES = 65_536;
export const MCP_MAX_ANSWER_BYTES = 262_144;
export const MCP_TIMEOUT_MS = 10_000;
export const MCP_CALLS_PER_MINUTE = 60;

/** Methods the log names; anything else a client sends is logged as `other`. */
const LOGGED_METHODS = new Set([
  'initialize',
  'notifications/initialized',
  'ping',
  'server/discover',
  'tools/list',
  'tools/call',
]);
const TOOL_NAMES = new Set(TOOL_SPECS.map((tool) => tool.name));

const forbidden: ApiResponse = { status: 403, body: { error: 'forbidden' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };

class Timeout extends Error {}

function withTimeout<T>(work: () => T | Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Timeout());
    }, ms);
  });
  return Promise.race([Promise.resolve().then(work), late]).finally(() => {
    clearTimeout(timer);
  });
}

function labels(request: RpcRequest | undefined): { method: string; tool: string } {
  if (request === undefined) return { method: '-', tool: '-' };
  const method = LOGGED_METHODS.has(request.method) ? request.method : 'other';
  if (method !== 'tools/call') return { method, tool: '-' };
  const name = request.params?.['name'];
  return { method, tool: typeof name === 'string' && TOOL_NAMES.has(name) ? name : 'other' };
}

const toResponse = (answer: McpAnswer): ApiResponse =>
  answer.body === undefined
    ? { status: answer.status }
    : { status: answer.status, body: answer.body };

export function mcpRoutes(options: {
  documents: DocumentStore;
  today: () => string;
  version: string;
  clock?: () => number;
  now?: () => string;
  newId?: () => string;
  log?: (line: string) => void;
  limit?: KeyRateLimit;
  timeoutMs?: number;
  /** Tests hand in a slow handler to reach the time limit. */
  handle?: (request: RpcRequest, ctx: McpContext) => McpAnswer | Promise<McpAnswer>;
}): Route[] {
  const { documents: store, today, version } = options;
  const clock = options.clock ?? Date.now;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;
  const log = options.log ?? console.log;
  const limit = options.limit ?? createRateLimit({ max: MCP_CALLS_PER_MINUTE, windowMs: 60_000 });
  const timeoutMs = options.timeoutMs ?? MCP_TIMEOUT_MS;
  const handle = options.handle ?? handleMcp;

  return [
    {
      method: 'POST',
      pattern: '/api/mcp',
      scope: 'assistant:connect',
      body: {
        kind: 'json',
        maxBytes: MCP_MAX_BODY_BYTES,
        badJson: { status: 400, body: rpcError(null, RPC.parse, 'Parse error') },
      },
      handler: async (http) => {
        const session = http.session;
        if (session === undefined) return unauthorized;
        // A cookie never reaches the tools, so no foreign page in the browser can call them.
        if (session.via !== 'key' || session.key === undefined) return forbidden;
        const key = session.key;
        const started = clock();
        const finish = (
          response: ApiResponse,
          outcome: string,
          request?: RpcRequest,
        ): ApiResponse => {
          const { method, tool } = labels(request);
          const ms = Math.max(0, Math.round(clock() - started));
          log(`mcp ${method} ${tool} key=${key.hint} status=${outcome} ${String(ms)}ms`);
          return response;
        };

        const taken = limit.take(key.id, started);
        if (!taken.ok) {
          return finish(
            {
              status: 429,
              body: { error: 'too-many-requests', retryAfterSeconds: taken.retryAfterS },
              headers: { 'Retry-After': String(taken.retryAfterS) },
            },
            '429',
          );
        }
        const parsed = parseRpc(http.body);
        if (!('ok' in parsed)) return finish(toResponse(parsed), parsed.outcome);
        const request = parsed.request;
        const era = selectEra(http.headers, request);
        if (!era.ok) return finish({ status: 400, body: era.body }, String(era.code), request);

        const ctx: McpContext = {
          template: key.template,
          // Read at every request, so that a switched-off area holds at once (Z3).
          areas: assistantAreas(getSettings(store)),
          today: today(),
          store,
          version,
          era: era.era,
          keyName: key.name,
          command: { by: session.accountId, now: now(), newId },
        };
        let answer: McpAnswer;
        try {
          answer = await withTimeout(() => handle(request, ctx), timeoutMs);
        } catch (reason) {
          if (!(reason instanceof Timeout)) throw reason;
          const body = rpcError(request.id ?? null, RPC.internal, 'timeout');
          return finish({ status: 200, body }, String(RPC.internal), request);
        }
        if (answer.body !== undefined && request.id !== undefined) {
          const bytes = Buffer.byteLength(JSON.stringify(answer.body));
          if (bytes > MCP_MAX_ANSWER_BYTES) {
            answer =
              request.method === 'tools/call'
                ? toolErrorAnswer({ ...request, id: request.id }, ctx, 'too-large')
                : {
                    status: 200,
                    body: rpcError(request.id, RPC.internal, 'Answer too large'),
                    outcome: String(RPC.internal),
                  };
          }
        }
        return finish(toResponse(answer), answer.outcome, request);
      },
    },
  ];
}

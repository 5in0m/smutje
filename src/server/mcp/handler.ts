// Answers one JSON-RPC message of the MCP access: handshake or discovery, list and call tools; tool errors are results with `isError` (ADR-036).
import { z } from 'zod';
import { invalidInputMessage, MESSAGES, type ToolErrorCode } from '../../app/assistant/messages.ts';
import { addRecipeFromAssistant } from '../../app/assistant/add-recipe.ts';
import { proposePlanDescription, proposePlanForAssistant } from '../../app/assistant/propose.ts';
import {
  householdForAssistant,
  listFoodsForAssistant,
  pantryForAssistant,
  planForAssistant,
  shoppingForAssistant,
} from '../../app/assistant/areas.ts';
import { getRecipeForAssistant, searchRecipesForAssistant } from '../../app/assistant/recipes.ts';
import type { CommandContext } from '../../app/context.ts';
import {
  META,
  MODERN_VERSIONS,
  pickProtocolVersion,
  RPC,
  rpcError,
  rpcRequestSchema,
  rpcResult,
  type RpcRequest,
} from '../../domain/assistant/jsonrpc.ts';
import {
  addRecipeInput,
  getPlanInput,
  getRecipeInput,
  listFoodsInput,
  searchRecipesInput,
  TOOL_SPECS,
  visibleTools,
  type AssistantArea,
  type ToolSpec,
} from '../../domain/assistant/tools.ts';
import { proposePlanInput } from '../../domain/assistant/proposal-input.ts';
import { templateAllows } from '../../domain/auth/api-keys.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { McpEra } from './era.ts';

export interface McpContext {
  template: string;
  areas: Readonly<Record<AssistantArea, boolean>>;
  today: string;
  store: DocumentStore;
  version: string;
  era: McpEra;
  /** Name of the key, stored as the origin of a proposal (ADR-037). */
  keyName: string;
  /** Who writes and when, for tools that store a proposal. */
  command: CommandContext;
}

/** HTTP status, JSON-RPC body (none for a notification) and what the log line says. */
export interface McpAnswer {
  status: number;
  body?: object;
  outcome: string;
}

/** How long a client may keep the list of tools and the discovery; short, so that switched-off areas soon show. */
export const MCP_TTL_MS = 60_000;

/** A tool error with its own sentence, beside the fixed ones of ToolErrorCode. */
interface ToolErrorText {
  toolError: string;
}

const TOOL_RUNNERS: Readonly<
  Record<
    string,
    (
      input: unknown,
      ctx: McpContext,
    ) => object | ToolErrorCode | ToolErrorText | Promise<object | ToolErrorCode | ToolErrorText>
  >
> = {
  search_recipes: (input, ctx) =>
    searchRecipesForAssistant(ctx.store, searchRecipesInput.parse(input), ctx.today),
  get_recipe: (input, ctx) => getRecipeForAssistant(ctx.store, getRecipeInput.parse(input).id),
  propose_plan: (input, ctx) =>
    proposePlanForAssistant(
      ctx.store,
      ctx.command,
      { proposal: proposePlanInput.parse(input).proposal, keyName: ctx.keyName },
      ctx.today,
    ),
  list_foods: (input, ctx) =>
    listFoodsForAssistant(ctx.store, listFoodsInput.parse(input), ctx.today),
  get_household: (_input, ctx) => householdForAssistant(ctx.store, ctx.today, ctx.areas),
  get_pantry: (_input, ctx) => pantryForAssistant(ctx.store, ctx.today),
  get_plan: (input, ctx) => planForAssistant(ctx.store, getPlanInput.parse(input), ctx.today),
  get_shopping_list: (_input, ctx) => shoppingForAssistant(ctx.store),
  add_recipe: (input, ctx) =>
    addRecipeFromAssistant(ctx.store, ctx.command, addRecipeInput.parse(input).recipe),
};

/** Descriptions built at each request, from what the household set. */
const DESCRIBERS: Readonly<Record<string, (ctx: McpContext) => string>> = {
  propose_plan: (ctx) => proposePlanDescription(ctx.store),
};

/** The message as one request or notification; anything else is an invalid request. */
export function parseRpc(body: unknown): { ok: true; request: RpcRequest } | McpAnswer {
  const parsed = rpcRequestSchema.safeParse(body);
  if (parsed.success) return { ok: true, request: parsed.data };
  const id = (body as { id?: unknown } | null)?.id;
  const echo =
    typeof id === 'string' || (typeof id === 'number' && Number.isInteger(id)) ? id : null;
  return {
    status: 400,
    body: rpcError(echo, RPC.invalidRequest, 'Invalid Request'),
    outcome: String(RPC.invalidRequest),
  };
}

const serverInfo = (ctx: McpContext): object => ({
  name: 'smutje',
  title: MESSAGES.serverTitle,
  version: ctx.version,
});

function toolError(text: string): object {
  return { content: [{ type: 'text', text }], isError: true };
}

function describe(tool: ToolSpec, ctx: McpContext): object {
  return {
    name: tool.name,
    description: DESCRIBERS[tool.name]?.(ctx) ?? MESSAGES.tools[tool.name] ?? tool.name,
    inputSchema: z.toJSONSchema(tool.input),
    annotations: { readOnlyHint: tool.readOnly },
  };
}

async function callTool(
  params: RpcRequest['params'],
  ctx: McpContext,
): Promise<object | 'unknown-tool'> {
  const tool = TOOL_SPECS.find((spec) => spec.name === params?.['name']);
  const run = tool && TOOL_RUNNERS[tool.name];
  if (tool === undefined || run === undefined) return 'unknown-tool';
  // A tool the template does not allow is not listed, so it is unknown to this key (Z2).
  if (!templateAllows(ctx.template, tool.scope)) return 'unknown-tool';
  if (tool.area !== undefined && !ctx.areas[tool.area])
    return toolError(MESSAGES.errors['area-off']);
  const input = tool.input.safeParse(params?.['arguments'] ?? {});
  if (!input.success) {
    return toolError(invalidInputMessage(input.error.issues.map((issue) => issue.path.join('.'))));
  }
  const data = await run(input.data, ctx);
  if (typeof data === 'string') return toolError(MESSAGES.errors[data]);
  if ('toolError' in data && typeof data.toolError === 'string') return toolError(data.toolError);
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
    isError: false,
  };
}

/** The result of a method of this era, or why there is none. */
async function resultOf(
  request: RpcRequest,
  ctx: McpContext,
): Promise<{ result: object } | { code: number; message: string }> {
  const visible = (): object[] =>
    visibleTools(ctx.template, ctx.areas).map((tool) => describe(tool, ctx));
  const modern = ctx.era === 'modern';
  switch (request.method) {
    case 'initialize':
      if (modern) break;
      return {
        result: {
          protocolVersion: pickProtocolVersion(request.params?.['protocolVersion']),
          capabilities: { tools: { listChanged: false } },
          serverInfo: serverInfo(ctx),
          instructions: MESSAGES.instructions,
        },
      };
    case 'ping':
      if (modern) break;
      return { result: {} };
    case 'server/discover':
      if (!modern) break;
      return {
        result: {
          supportedVersions: [...MODERN_VERSIONS],
          capabilities: { tools: { listChanged: false } },
          instructions: MESSAGES.instructions,
          ttlMs: MCP_TTL_MS,
          cacheScope: 'private',
        },
      };
    case 'tools/list':
      return {
        result: modern
          ? { tools: visible(), ttlMs: MCP_TTL_MS, cacheScope: 'private' }
          : { tools: visible() },
      };
    case 'tools/call': {
      const result = await callTool(request.params, ctx);
      if (result === 'unknown-tool') return { code: RPC.invalidParams, message: 'Unknown tool' };
      return { result };
    }
  }
  return { code: RPC.methodNotFound, message: 'Method not found' };
}

/** A tool result with `isError` for a request that has an id, in the shape of its era. */
export function toolErrorAnswer(
  request: RpcRequest & { id: string | number },
  ctx: McpContext,
  code: ToolErrorCode,
): McpAnswer {
  return finish(request.id, toolError(MESSAGES.errors[code]), ctx);
}

function finish(id: string | number, result: object, ctx: McpContext): McpAnswer {
  const body =
    ctx.era === 'modern'
      ? { resultType: 'complete', ...result, _meta: { [META.serverInfo]: serverInfo(ctx) } }
      : result;
  const isError = (result as { isError?: unknown }).isError === true;
  return { status: 200, body: rpcResult(id, body), outcome: isError ? 'error' : 'ok' };
}

/** One request answers 200 with a result or an error; a notification gets 202 without body. */
export async function handleMcp(request: RpcRequest, ctx: McpContext): Promise<McpAnswer> {
  if (request.id === undefined) return { status: 202, outcome: 'ok' };
  const answer = await resultOf(request, ctx);
  if ('code' in answer) {
    // Modern servers answer an unknown method with 404, so clients can tell it from a missing endpoint.
    const status = answer.code === RPC.methodNotFound && ctx.era === 'modern' ? 404 : 200;
    return {
      status,
      body: rpcError(request.id, answer.code, answer.message),
      outcome: String(answer.code),
    };
  }
  return finish(request.id, answer.result, ctx);
}

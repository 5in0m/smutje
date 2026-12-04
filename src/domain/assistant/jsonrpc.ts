// JSON-RPC 2.0 for the MCP access: request schema, answers, error codes and the supported protocol versions (ADR-036).
import { z } from 'zod';

/** Newest first. 2026-07-28 is stateless with metadata per request; 2025-11-25 opens with `initialize`. */
export const MCP_PROTOCOL_VERSIONS = ['2026-07-28', '2025-11-25'] as const;
export type McpProtocolVersion = (typeof MCP_PROTOCOL_VERSIONS)[number];
/** Versions without `initialize`: every request carries its version in `_meta`. */
export const MODERN_VERSIONS: readonly McpProtocolVersion[] = ['2026-07-28'];
/** Versions that negotiate with `initialize`. */
export const HANDSHAKE_VERSIONS: readonly McpProtocolVersion[] = ['2025-11-25'];

/** Keys of the metadata a modern request carries in `params._meta`. */
export const META = {
  protocolVersion: 'io.modelcontextprotocol/protocolVersion',
  clientCapabilities: 'io.modelcontextprotocol/clientCapabilities',
  serverInfo: 'io.modelcontextprotocol/serverInfo',
} as const;

export const rpcRequestSchema = z.strictObject({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string().max(200), z.int()]).optional(),
  method: z.string().min(1).max(100),
  params: z.record(z.string(), z.unknown()).optional(),
});
export type RpcRequest = z.infer<typeof rpcRequestSchema>;

export const RPC = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  headerMismatch: -32020,
  unsupportedVersion: -32022,
} as const;

export function rpcResult(id: string | number, result: unknown): object {
  return { jsonrpc: '2.0', id, result };
}

export function rpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): object {
  const error = data === undefined ? { code, message } : { code, message, data };
  return { jsonrpc: '2.0', id, error };
}

export function isMcpVersion(value: unknown): value is McpProtocolVersion {
  return (MCP_PROTOCOL_VERSIONS as readonly unknown[]).includes(value);
}

/** The version `initialize` answers with: the client's if it negotiates by handshake, else the newest that does. */
export function pickProtocolVersion(requested: unknown): string {
  const known = HANDSHAKE_VERSIONS.find((version) => version === requested);
  return known ?? HANDSHAKE_VERSIONS[0] ?? MCP_PROTOCOL_VERSIONS[0];
}

/** `params._meta` as an object, or undefined. */
export function metaOf(params: RpcRequest['params']): Record<string, unknown> | undefined {
  const meta = params?.['_meta'];
  return typeof meta === 'object' && meta !== null && !Array.isArray(meta)
    ? (meta as Record<string, unknown>)
    : undefined;
}

// Which version of MCP a request speaks, from its headers and `_meta`; modern requests must repeat method and name in headers (ADR-036).
import type { IncomingHttpHeaders } from 'node:http';
import {
  isMcpVersion,
  META,
  metaOf,
  MCP_PROTOCOL_VERSIONS,
  MODERN_VERSIONS,
  RPC,
  rpcError,
  type RpcRequest,
} from '../../domain/assistant/jsonrpc.ts';

/** `modern`: stateless with metadata per request (2026-07-28); `legacy`: opens with `initialize` (2025-11-25). */
export type McpEra = 'modern' | 'legacy';

export type EraResult = { ok: true; era: McpEra } | { ok: false; code: number; body: object };

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? undefined : value;

function refuse(request: RpcRequest, code: number, message: string, data?: unknown): EraResult {
  return { ok: false, code, body: rpcError(request.id ?? null, code, message, data) };
}

/** Every refusal here is answered with HTTP 400. */
export function selectEra(headers: IncomingHttpHeaders, request: RpcRequest): EraResult {
  const raw = headers['mcp-protocol-version'];
  const version = single(raw);
  const meta = metaOf(request.params);
  const metaVersion = meta?.[META.protocolVersion];

  if (raw === undefined) {
    // A modern request names its version in `_meta` and must also send the header.
    if (metaVersion !== undefined) {
      return refuse(request, RPC.headerMismatch, 'Missing MCP-Protocol-Version header');
    }
    return { ok: true, era: 'legacy' };
  }
  if (!isMcpVersion(version)) {
    return refuse(request, RPC.unsupportedVersion, 'Unsupported protocol version', {
      supported: [...MCP_PROTOCOL_VERSIONS],
      requested: typeof version === 'string' ? version.slice(0, 40) : null,
    });
  }
  if (!MODERN_VERSIONS.includes(version)) return { ok: true, era: 'legacy' };

  if (single(headers['mcp-method']) !== request.method) {
    return refuse(request, RPC.headerMismatch, 'Mcp-Method header does not match the body');
  }
  if (request.method === 'tools/call' && single(headers['mcp-name']) !== request.params?.['name']) {
    return refuse(request, RPC.headerMismatch, 'Mcp-Name header does not match the body');
  }
  if (request.id === undefined) return { ok: true, era: 'modern' };
  if (metaVersion === undefined || meta?.[META.clientCapabilities] === undefined) {
    return refuse(request, RPC.invalidParams, 'Missing required _meta fields');
  }
  if (metaVersion !== version) {
    return refuse(request, RPC.headerMismatch, 'MCP-Protocol-Version header does not match _meta');
  }
  return { ok: true, era: 'modern' };
}

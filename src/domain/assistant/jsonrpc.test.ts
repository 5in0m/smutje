// Tests the JSON-RPC parts of the MCP access: versions, request schema, answers (ADR-036).
import { describe, expect, it } from 'vitest';
import {
  isMcpVersion,
  metaOf,
  pickProtocolVersion,
  rpcError,
  rpcRequestSchema,
} from './jsonrpc.ts';

describe('pickProtocolVersion', () => {
  it('keeps a handshake version of the client', () => {
    expect(pickProtocolVersion('2025-11-25')).toBe('2025-11-25');
  });

  // 2026-07-28 has no `initialize`, so a handshake never answers with it.
  it.each(['1999-01-01', undefined, 42, '2026-07-28'])('answers %j with 2025-11-25', (value) => {
    expect(pickProtocolVersion(value)).toBe('2025-11-25');
  });
});

it('knows both supported versions', () => {
  expect(isMcpVersion('2026-07-28')).toBe(true);
  expect(isMcpVersion('2025-11-25')).toBe(true);
  expect(isMcpVersion('2025-06-18')).toBe(false);
});

describe('rpcRequestSchema', () => {
  it('takes a request and a notification', () => {
    expect(rpcRequestSchema.safeParse({ jsonrpc: '2.0', id: 1, method: 'ping' }).success).toBe(
      true,
    );
    expect(
      rpcRequestSchema.safeParse({ jsonrpc: '2.0', method: 'notifications/initialized' }).success,
    ).toBe(true);
  });

  it.each([
    ['version 1.0', { jsonrpc: '1.0', id: 1, method: 'ping' }],
    ['an array', [{ jsonrpc: '2.0', id: 1, method: 'ping' }]],
    ['params as an array', { jsonrpc: '2.0', id: 1, method: 'ping', params: [] }],
    ['an id that is null', { jsonrpc: '2.0', id: null, method: 'ping' }],
    ['a response', { jsonrpc: '2.0', id: 1, result: {} }],
  ])('refuses %s', (_, value) => {
    expect(rpcRequestSchema.safeParse(value).success).toBe(false);
  });
});

it('writes an error with data only when given', () => {
  expect(rpcError(null, -32700, 'Parse error')).toEqual({
    jsonrpc: '2.0',
    id: null,
    error: { code: -32700, message: 'Parse error' },
  });
  expect(rpcError(1, -32022, 'x', { supported: [] })).toMatchObject({
    error: { data: { supported: [] } },
  });
});

it('reads _meta only as an object', () => {
  expect(metaOf({ _meta: { a: 1 } })).toEqual({ a: 1 });
  expect(metaOf({ _meta: [] })).toBeUndefined();
  expect(metaOf(undefined)).toBeUndefined();
});

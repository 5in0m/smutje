// Request and answer formats of OAuth for MCP: registration (RFC 7591), consent and the list of connections (ADR-052).
import { z } from 'zod';

const param = z.string().max(600);

/** Loose on purpose: RFC 7591 lets a client send fields the server does not know, which are skipped. */
export const registerRequest = z.looseObject({
  redirect_uris: z.array(z.string()).min(1).max(5),
  client_name: z.string().max(200).optional(),
  token_endpoint_auth_method: z.literal('none').optional(),
  grant_types: z.array(z.enum(['authorization_code', 'refresh_token'])).optional(),
  response_types: z.array(z.literal('code')).optional(),
  scope: z.string().max(200).optional(),
});
export type RegisterRequest = z.infer<typeof registerRequest>;

export const authorizeParams = z.strictObject({
  client_id: param,
  redirect_uri: param,
  response_type: param,
  code_challenge: param,
  code_challenge_method: param,
  state: z.string().max(500).optional(),
  scope: param.optional(),
  resource: param.optional(),
});
export type AuthorizeParams = z.infer<typeof authorizeParams>;

export const authorizeCheckResponse = z.union([
  z.strictObject({
    ok: z.literal(true),
    clientName: z.string(),
    redirectHost: z.string(),
    loopback: z.boolean(),
    login: z.string(),
  }),
  z.strictObject({
    ok: z.literal(false),
    reason: z.enum(['unknown-client', 'bad-redirect', 'too-many-grants', 'off']),
  }),
  z.strictObject({ ok: z.literal(false), reason: z.literal('redirect'), redirect: z.string() }),
]);
export type AuthorizeCheckResponse = z.infer<typeof authorizeCheckResponse>;

export const authorizeDecision = authorizeParams.extend({ allow: z.boolean() });
export type AuthorizeDecision = z.infer<typeof authorizeDecision>;
export const authorizeDecisionResponse = z.strictObject({ redirect: z.string() });

export const grantView = z.strictObject({
  id: z.string(),
  clientName: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
  /** Only in the list of an admin, who sees the connections of every account. */
  login: z.string().optional(),
});
export type GrantView = z.infer<typeof grantView>;

export const listGrantsResponse = z.strictObject({ grants: z.array(grantView) });

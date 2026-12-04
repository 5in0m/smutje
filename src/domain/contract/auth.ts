// Request and answer formats of setup, login and the own account, shared by server and interface (ADR-004).
import { z } from 'zod';
import { idSchema, personSchema } from '../model/schema.ts';

export const LOGIN_PATTERN = /^[a-z0-9._-]{1,40}$/;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 200;

/** Lower-cased before the check. */
export const loginSchema = z.string().trim().toLowerCase().regex(LOGIN_PATTERN);
export const passwordSchema = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

export const setupRequestSchema = z.strictObject({
  setupCode: z.string().trim().toUpperCase().max(40),
  login: loginSchema,
  name: z.string().trim().min(1).max(60),
  password: passwordSchema,
});

/**
 * Looser than the setup on purpose: a login or password that could never exist is a failed
 * login (and counts as one), not a malformed request.
 */
export const loginRequestSchema = z.strictObject({
  login: z.string().trim().toLowerCase().min(1).max(200),
  password: z.string().min(1).max(PASSWORD_MAX),
});

export const roleSchema = z.enum(['admin', 'member']);

export const meResponseSchema = z.strictObject({
  account: z.strictObject({ id: idSchema, login: z.string(), role: roleSchema }),
  person: personSchema,
});

export const setupStatusSchema = z.strictObject({ needed: z.boolean() });

export const errorResponseSchema = z.object({
  error: z.string(),
  retryAfterSeconds: z.number().int().min(0).optional(),
});

export type SetupRequest = z.infer<typeof setupRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type MeResponse = z.infer<typeof meResponseSchema>;
export type SetupStatus = z.infer<typeof setupStatusSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

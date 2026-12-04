// Talks to the own server over HTTP and checks every answer against its schema (ADR-003, ARCHITECTURE.md §11).
import type { z } from 'zod';
import { errorResponseSchema } from '../../domain/contract/auth.ts';

/** `body` is the unchecked error body (findings of 422, version of 409); callers check it with their schema. */
export type ApiResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; error: string; retryAfterSeconds?: number; body?: unknown };

type Fetch = typeof fetch;

async function toResult<S extends z.ZodType>(
  response: Response,
  schema: S | undefined,
): Promise<ApiResult<z.infer<S>>> {
  const body: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) {
    const parsed = errorResponseSchema.safeParse(body);
    if (!parsed.success) return { ok: false, status: response.status, error: 'unknown' };
    const { error, retryAfterSeconds } = parsed.data;
    return retryAfterSeconds === undefined
      ? { ok: false, status: response.status, error, body }
      : { ok: false, status: response.status, error, retryAfterSeconds, body };
  }
  if (schema === undefined) return { ok: true, value: undefined as z.infer<S> };
  const parsed = schema.safeParse(body);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, status: response.status, error: 'bad-response' };
}

async function request<S extends z.ZodType>(
  path: string,
  init: RequestInit,
  schema: S | undefined,
  fetcher: Fetch,
): Promise<ApiResult<z.infer<S>>> {
  let response: Response;
  try {
    response = await fetcher(path, { ...init, credentials: 'same-origin' });
  } catch {
    return { ok: false, status: 0, error: 'network' };
  }
  return toResult(response, schema);
}

export function getJson<S extends z.ZodType>(
  path: string,
  schema: S,
  fetcher: Fetch = fetch,
): Promise<ApiResult<z.infer<S>>> {
  return request(path, { method: 'GET' }, schema, fetcher);
}

/** Without a schema the answer carries no value (204). */
export function sendJson<S extends z.ZodType>(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  body: unknown,
  schema?: S,
  fetcher: Fetch = fetch,
): Promise<ApiResult<z.infer<S>>> {
  const init = {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
  return request(path, init, schema, fetcher);
}

/** Sends raw bytes as `application/octet-stream`, e.g. a file for the import. */
export function sendBytes<S extends z.ZodType>(
  path: string,
  body: Blob,
  schema: S,
  fetcher: Fetch = fetch,
): Promise<ApiResult<z.infer<S>>> {
  const init = {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body,
  };
  return request(path, init, schema, fetcher);
}

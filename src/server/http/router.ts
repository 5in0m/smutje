// Routes requests under /api/ to handlers and answers with JSON; limits and checks the request body (JSON, form or bytes) per route (ARCHITECTURE.md §11, ADR-003, ADR-031, ADR-052).
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import type { ApiScope } from '../../domain/auth/api-keys.ts';
import type { CalendarOptions } from '../../domain/calendar/options.ts';

export interface ApiRequest {
  method: string;
  path: string;
  params: Readonly<Record<string, string>>;
  query: URLSearchParams;
  headers: IncomingHttpHeaders;
  body: unknown;
  /** Set by the guard for every route that needs a session (src/server/auth/guard.ts); `via` says whether a cookie or an API key signed in (ADR-032). */
  session?: {
    accountId: string;
    personId: string;
    role: 'admin' | 'member';
    via: 'cookie' | 'key';
    /** Only with `via: 'key'`: which key signed in (ADR-036). */
    key?: {
      id: string;
      name: string;
      hint: string;
      template: string;
      /** Only for a `calendar-feed` key (T2). */
      options?: CalendarOptions;
    };
  };
}
export interface ApiResponse {
  status: number;
  /** JSON, or bytes as they are (then `headers` names the `Content-Type`). */
  body?: unknown;
  headers?: Readonly<Record<string, string>>;
}
export type Handler = (request: ApiRequest) => ApiResponse | Promise<ApiResponse>;
export type RouteBody =
  /** `badJson` replaces the answer to a body that is no JSON (MCP answers with a JSON-RPC error, ADR-036). */
  | { kind: 'json'; maxBytes: number; badJson?: ApiResponse }
  | { kind: 'binary'; maxBytes: number }
  /** `application/x-www-form-urlencoded` as `Record<string, string>`; a wrong type or a key twice is 400 `invalid_request` (RFC 6749, ADR-052). */
  | { kind: 'form'; maxBytes: number };
export interface Route {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  pattern: string;
  handler: Handler;
  /** Body of POST and PUT; default JSON up to `MAX_JSON_BYTES`. `binary` hands the handler a `Uint8Array`, `form` a `Record<string, string>`. */
  body?: RouteBody;
  /** The right an API key needs here; without it the route takes only a session (ADR-032). */
  scope?: ApiScope;
  /**
   * Only here the guard reads the key from `?key=` and never from a header; calendar apps send no
   * headers (T2, ADR-023). Never set it on a route that writes.
   */
  keyInQuery?: true;
}

export const MAX_JSON_BYTES = 1_048_576;
const DEFAULT_BODY: RouteBody = { kind: 'json', maxBytes: MAX_JSON_BYTES };

/** Matches the segments of a pattern like `/api/recipes/:id`; a parameter is never empty. Throws a URIError on bad escapes. */
function matchPattern(pattern: string, path: string): Record<string, string> | undefined {
  const wanted = pattern.split('/');
  const given = path.split('/');
  if (wanted.length !== given.length) return undefined;
  const params: Record<string, string> = {};
  for (const [index, part] of wanted.entries()) {
    const value = given[index] ?? '';
    if (part.startsWith(':')) {
      if (value === '') return undefined;
      params[part.slice(1)] = decodeURIComponent(value);
    } else if (part !== value) {
      return undefined;
    }
  }
  return params;
}

export function matchRoute(
  routes: readonly Route[],
  method: string,
  path: string,
): { route: Route; params: Record<string, string> } | 'not-found' | { allow: string[] } {
  const allow: string[] = [];
  for (const route of routes) {
    const params = matchPattern(route.pattern, path);
    if (params === undefined) continue;
    if (route.method === method) return { route, params };
    if (!allow.includes(route.method)) allow.push(route.method);
  }
  return allow.length > 0 ? { allow } : 'not-found';
}

class TooLarge extends Error {}

/** Collects the body up to `maxBytes`; stops collecting as soon as the limit is passed. */
function readBody(request: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (Number(request.headers['content-length'] ?? 0) > maxBytes) {
      reject(new TooLarge());
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    const onData = (chunk: Buffer): void => {
      size += chunk.length;
      if (size > maxBytes) {
        request.off('data', onData).off('end', onEnd);
        reject(new TooLarge());
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = (): void => {
      resolve(Buffer.concat(chunks));
    };
    request.on('data', onData).once('end', onEnd).once('error', reject);
  });
}

/**
 * Throws away what is left of a body that was too large, so that the client can read the answer.
 * Past one more `maxBytes` the connection is cut.
 */
function discardBody(request: IncomingMessage, maxBytes: number): void {
  let discarded = 0;
  request.on('data', (chunk: Buffer) => {
    discarded += chunk.length;
    if (discarded > maxBytes) request.destroy();
  });
  request.resume();
}

function contentType(request: IncomingMessage): string | undefined {
  return request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
}

const MEDIA_TYPES: Readonly<Record<RouteBody['kind'], string>> = {
  json: 'application/json',
  binary: 'application/octet-stream',
  form: 'application/x-www-form-urlencoded',
};

function send(response: ServerResponse, answer: ApiResponse): void {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store', ...answer.headers };
  if (answer.body === undefined) {
    response.writeHead(answer.status, headers).end();
    return;
  }
  if (answer.body instanceof Uint8Array) {
    headers['Content-Type'] ??= 'application/octet-stream';
    headers['Content-Length'] = String(answer.body.byteLength);
    response.writeHead(answer.status, headers).end(answer.body);
    return;
  }
  const text = JSON.stringify(answer.body);
  headers['Content-Type'] = 'application/json; charset=utf-8';
  headers['Content-Length'] = String(Buffer.byteLength(text));
  response.writeHead(answer.status, headers).end(text);
}

function error(status: number, code: string, headers?: Record<string, string>): ApiResponse {
  return headers ? { status, body: { error: code }, headers } : { status, body: { error: code } };
}

/** The fields of a form; undefined if a key comes twice. */
function readForm(raw: Buffer): Record<string, string> | undefined {
  // Without a prototype, so that a key like `__proto__` stays a plain field.
  const form = Object.create(null) as Record<string, string>;
  for (const [key, value] of new URLSearchParams(raw.toString('utf8'))) {
    if (Object.hasOwn(form, key)) return undefined;
    form[key] = value;
  }
  return form;
}

async function answer(routes: readonly Route[], request: IncomingMessage): Promise<ApiResponse> {
  const method = request.method ?? 'GET';
  const url = new URL(request.url ?? '/', 'http://localhost');
  let match: ReturnType<typeof matchRoute>;
  try {
    match = matchRoute(routes, method, url.pathname);
  } catch {
    return error(400, 'bad-request');
  }
  if (match === 'not-found') return error(404, 'not-found');
  if ('allow' in match) return error(405, 'method-not-allowed', { Allow: match.allow.join(', ') });

  let body: unknown = undefined;
  if (method === 'POST' || method === 'PUT') {
    const limits = match.route.body ?? DEFAULT_BODY;
    if (contentType(request) !== MEDIA_TYPES[limits.kind]) {
      // OAuth clients expect a 400 with an OAuth code, never a 415 (ADR-052).
      return limits.kind === 'form'
        ? error(400, 'invalid_request')
        : error(415, 'unsupported-media-type');
    }
    let raw: Buffer;
    try {
      raw = await readBody(request, limits.maxBytes);
    } catch (reason) {
      if (!(reason instanceof TooLarge)) throw reason;
      discardBody(request, limits.maxBytes);
      return error(413, 'too-large');
    }
    if (limits.kind === 'binary') body = new Uint8Array(raw);
    else if (limits.kind === 'form') {
      body = readForm(raw);
      if (body === undefined) return error(400, 'invalid_request');
    } else {
      try {
        body = JSON.parse(raw.toString('utf8')) as unknown;
      } catch {
        return limits.badJson ?? error(400, 'bad-json');
      }
    }
  }
  const apiRequest: ApiRequest = {
    method,
    path: url.pathname,
    params: match.params,
    query: url.searchParams,
    headers: request.headers,
    body,
  };
  return match.route.handler(apiRequest);
}

export function createApiHandler(
  routes: readonly Route[],
): (request: IncomingMessage, response: ServerResponse) => Promise<void> {
  return async (request, response) => {
    let result: ApiResponse;
    try {
      result = await answer(routes, request);
    } catch (reason) {
      console.error(reason);
      result = error(500, 'internal');
    }
    send(response, result);
  };
}

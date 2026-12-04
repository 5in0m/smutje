// One request to Google over safeFetch: only the hosts of ARCHITECTURE.md §11 (OAuth, Calendar, Tasks), https, no redirects; status and JSON, never a body in a log or an error (T6, ADR-030, ADR-040).
import type { GoogleFailure } from '../../domain/ports.ts';
import type { safeFetch, SafeFetchOptions } from '../fetch/safe-fetch.ts';
import { decodeBody } from '../fetch/text.ts';

export const GOOGLE_HOSTS = [
  'oauth2.googleapis.com',
  'www.googleapis.com',
  'tasks.googleapis.com',
] as const;
const LIMITS = { allowHttp: false, maxRedirects: 0, timeoutMs: 20_000, maxBytes: 5_000_000 };

export type GoogleFetch = typeof safeFetch;

export interface GoogleCall {
  method: SafeFetchOptions['method'];
  url: string;
  token?: string;
  json?: unknown;
  form?: Readonly<Record<string, string>>;
}

export type GoogleAnswer =
  { ok: true; status: number; json: unknown } | { ok: false; reason: GoogleFailure };

function allowed(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' && (GOOGLE_HOSTS as readonly string[]).includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/** Status and parsed JSON (null if the body is empty or no JSON); `network` for every transport failure. */
export async function googleRequest(fetch: GoogleFetch, call: GoogleCall): Promise<GoogleAnswer> {
  if (!allowed(call.url)) return { ok: false, reason: 'network' };
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (call.token !== undefined) headers['Authorization'] = `Bearer ${call.token}`;
  let body: string | undefined;
  if (call.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(call.json);
  } else if (call.form !== undefined) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(call.form).toString();
  }
  const result = await fetch(call.url, {
    ...LIMITS,
    method: call.method,
    headers,
    ...(body === undefined ? {} : { body }),
  });
  if (!result.ok) return { ok: false, reason: 'network' };
  let json: unknown = null;
  const text = decodeBody(result.body, 'application/json; charset=utf-8');
  if (text.trim() !== '') {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { ok: true, status: result.status, json };
}

/** The failure for a status that is not success: 401, 403/429 as quota, 404, 410, else network. */
export function failureOf(status: number, json: unknown): GoogleFailure {
  if (status === 401) return 'unauthorized';
  if (status === 429) return 'quota';
  if (status === 403) {
    // Google reports rate limits as 403 with a reason; other 403 mean the right is missing.
    const text = JSON.stringify(json ?? '');
    return /rateLimitExceeded|userRateLimitExceeded|quotaExceeded/.test(text) ? 'quota' : 'reauth';
  }
  if (status === 404) return 'not-found';
  if (status === 410) return 'gone';
  return 'network';
}

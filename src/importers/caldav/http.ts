// One request to the household's CalDAV server over safeFetch: Basic auth in the header (never in the address), https only unless the home network exception holds for exactly this host, 5 MB, status and text; never a body, address or password in a log or an error (T7, ARCHITECTURE.md §11, ADR-041).
import type { CaldavAccess, CaldavFailure } from '../../domain/ports.ts';
import type { safeFetch, SafeFetchOptions } from '../fetch/safe-fetch.ts';
import { decodeBody } from '../fetch/text.ts';
import { MAX_XML_BYTES } from './xml.ts';

export type DavFetch = typeof safeFetch;

export interface DavCall {
  method: SafeFetchOptions['method'];
  url: string;
  depth?: '0' | '1';
  xml?: string;
  ics?: string;
  ifMatch?: string;
  ifNoneMatch?: '*';
}
export type DavAnswer =
  | { ok: true; status: number; url: string; text: string; etag?: string }
  | { ok: false; reason: CaldavFailure };

const LIMITS = { allowHttp: false, maxRedirects: 3, timeoutMs: 20_000, maxBytes: MAX_XML_BYTES };

/** The hostname of the address the household entered, when it allowed its home network. */
export function privateHostOf(access: CaldavAccess): string | undefined {
  if (!access.allowPrivateHost) return undefined;
  try {
    return new URL(access.url).hostname.replace(/^\[(.*)\]$/, '$1');
  } catch {
    return undefined;
  }
}

function basic(access: CaldavAccess): string {
  const bytes = new TextEncoder().encode(`${access.username}:${access.password}`);
  return `Basic ${Buffer.from(bytes).toString('base64')}`;
}

export async function davRequest(
  fetch: DavFetch,
  access: CaldavAccess,
  call: DavCall,
): Promise<DavAnswer> {
  const headers: Record<string, string> = { Authorization: basic(access) };
  if (call.depth !== undefined) headers['Depth'] = call.depth;
  if (call.ifMatch !== undefined) headers['If-Match'] = call.ifMatch;
  if (call.ifNoneMatch !== undefined) headers['If-None-Match'] = call.ifNoneMatch;
  let body: string | undefined;
  if (call.xml !== undefined) {
    headers['Content-Type'] = 'application/xml; charset=utf-8';
    body = call.xml;
  } else if (call.ics !== undefined) {
    headers['Content-Type'] = 'text/calendar; charset=utf-8';
    body = call.ics;
  }
  const host = privateHostOf(access);
  const result = await fetch(call.url, {
    ...LIMITS,
    method: call.method,
    headers,
    ...(body === undefined ? {} : { body }),
    ...(host === undefined ? {} : { allowPrivateHost: host }),
  });
  if (!result.ok) {
    if (result.reason === 'blocked-address') return { ok: false, reason: 'private' };
    if (result.reason === 'too-large') return { ok: false, reason: 'bad-response' };
    return { ok: false, reason: 'network' };
  }
  const text = decodeBody(result.body, result.contentType || 'application/xml; charset=utf-8');
  return {
    ok: true,
    status: result.status,
    url: result.url,
    text,
    ...(result.etag === undefined ? {} : { etag: result.etag }),
  };
}

/** The failure for a status that is not success. */
export function failureOf(status: number): CaldavFailure {
  if (status === 401) return 'auth';
  if (status === 404 || status === 410) return 'not-found';
  if (status === 412) return 'precondition';
  return 'network';
}

/** Text for an XML body: `&`, `<`, `>` escaped. */
export const xmlText = (s: string): string =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** `href` of an answer as an absolute address, resolved against the address that was asked. */
export function absolute(href: string, base: string): string | undefined {
  try {
    const url = new URL(href, base);
    url.hash = '';
    url.search = '';
    return url.href;
  } catch {
    return undefined;
  }
}

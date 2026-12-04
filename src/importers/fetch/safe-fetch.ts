// The only way the server fetches a foreign address: public IPs only (checked at every connection), private ones of a home network only for the one host the household allowed, ports 80/443, no cookies, hard limits (ARCHITECTURE.md §11, ADR-030, ADR-041).
import { lookup as dnsLookup } from 'node:dns';
import type { LookupAddress } from 'node:dns';
import { request as httpRequest } from 'node:http';
import type { ClientRequest, IncomingMessage, RequestOptions } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import type { LookupFunction } from 'node:net';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';
import { addressCheckFor, isPublicAddress } from './address.ts';

export interface SafeFetchOptions {
  // PATCH and DELETE for Google Calendar (T6); PUT, PROPFIND, REPORT and MKCALENDAR for CalDAV (T7)
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT' | 'PROPFIND' | 'REPORT' | 'MKCALENDAR';
  headers?: Readonly<Record<string, string>>;
  body?: string; // not with GET and DELETE
  allowHttp: boolean; // recipe pages true, AI provider false
  maxRedirects: number; // recipe pages 5, AI provider 0
  timeoutMs: number; // recipe pages 10_000, AI 60_000, model list 10_000
  maxBytes: number; // recipe pages 5_000_000, AI 2_000_000, model list 5_000_000
  userAgent?: string; // default USER_AGENT; Open Food Facts asks for `Smutje/<version>` (ADR-027)
  /**
   * CalDAV in the home network (T7, ADR-041): for exactly this hostname private addresses of a home
   * network and `http://` are allowed; loopback and link-local never. A redirect to another host
   * loses the exception and the `Authorization` header.
   */
  allowPrivateHost?: string;
}

export type SafeFetchFailure =
  | 'bad-url'
  | 'blocked-address'
  | 'too-many-redirects'
  | 'timeout'
  | 'too-large'
  | 'network'
  | 'bad-encoding';

export type SafeFetchResult =
  | {
      ok: true;
      status: number;
      url: string;
      contentType: string;
      body: Uint8Array;
      /** The `ETag` header, only when the answer has one (CalDAV, T7). */
      etag?: string;
    }
  | { ok: false; reason: SafeFetchFailure };

export interface SafeFetchDeps {
  isAllowed?: (ip: string) => boolean;
  lookup?: LookupFunction;
  /** Only for tests: connect to this local port instead of 80/443; the address check stays unchanged. */
  testPort?: number;
}

export const USER_AGENT = 'Mozilla/5.0 (compatible; Smutje)';
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const BLOCKED_CODE = 'ESMUTJEBLOCKED';

type Hop = SafeFetchResult | { ok: 'redirect'; location: string; status: number };

const failure = (reason: SafeFetchFailure): SafeFetchResult => ({ ok: false, reason });

function checkUrl(text: string, base: string | undefined, allowHttp: boolean): URL | undefined {
  let url: URL;
  try {
    url = new URL(text, base);
  } catch {
    return undefined;
  }
  const schemeOk = url.protocol === 'https:' || (allowHttp && url.protocol === 'http:');
  if (!schemeOk || url.username !== '' || url.password !== '') return undefined;
  if (url.port !== '' && url.port !== '80' && url.port !== '443') return undefined;
  return url;
}

const bareHost = (url: URL) => url.hostname.replace(/^\[(.*)\]$/, '$1');

/** Resolves all addresses and hands them on only when every one is allowed, so the check covers the connection itself. */
function guardedLookup(
  resolve: LookupFunction,
  isAllowed: (ip: string) => boolean,
): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) {
        callback(error, '', 0);
        return;
      }
      const list: LookupAddress[] =
        typeof addresses === 'string'
          ? [{ address: addresses, family: isIP(addresses) }]
          : addresses;
      const first = list[0];
      if (first === undefined || !list.every((entry) => isAllowed(entry.address))) {
        callback(Object.assign(new Error('blocked address'), { code: BLOCKED_CODE }), '', 0);
        return;
      }
      if (options.all === true) callback(null, list);
      else callback(null, first.address, first.family);
    });
  };
}

function requestHeaders(options: SafeFetchOptions, body: string | undefined) {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    const lower = name.toLowerCase();
    if (lower !== 'cookie' && lower !== 'user-agent') headers[name] = value;
  }
  headers['User-Agent'] = options.userAgent ?? USER_AGENT;
  headers['Accept-Encoding'] = 'identity';
  if (body !== undefined) headers['Content-Length'] = String(Buffer.byteLength(body));
  return headers;
}

function decode(raw: Buffer, encoding: string, maxBytes: number): Uint8Array | SafeFetchFailure {
  try {
    if (encoding === '' || encoding === 'identity') return raw;
    if (encoding === 'gzip' || encoding === 'x-gzip')
      return gunzipSync(raw, { maxOutputLength: maxBytes });
    if (encoding === 'deflate') return inflateSync(raw, { maxOutputLength: maxBytes });
    if (encoding === 'br') return brotliDecompressSync(raw, { maxOutputLength: maxBytes });
  } catch (error) {
    return error instanceof RangeError ? 'too-large' : 'bad-encoding';
  }
  return 'bad-encoding';
}

function readBody(
  res: IncomingMessage,
  url: string,
  maxBytes: number,
  req: ClientRequest,
  done: (hop: Hop) => void,
): void {
  const chunks: Buffer[] = [];
  let total = 0;
  res.on('data', (chunk: Buffer) => {
    total += chunk.byteLength;
    if (total > maxBytes) {
      done(failure('too-large'));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  res.on('error', () => {
    done(failure('network'));
  });
  res.on('end', () => {
    const encoding = (res.headers['content-encoding'] ?? '').trim().toLowerCase();
    const body = decode(Buffer.concat(chunks), encoding, maxBytes);
    if (typeof body === 'string') {
      done(failure(body));
      return;
    }
    const contentType = res.headers['content-type'] ?? '';
    const etag = res.headers.etag;
    done({
      ok: true,
      status: res.statusCode ?? 0,
      url,
      contentType,
      body: new Uint8Array(body),
      ...(etag === undefined ? {} : { etag }),
    });
  });
}

function requestOnce(
  url: URL,
  method: SafeFetchOptions['method'],
  body: string | undefined,
  options: SafeFetchOptions,
  lookup: LookupFunction,
  testPort: number | undefined,
  signal: AbortSignal,
): Promise<Hop> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (hop: Hop) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      resolve(hop);
    };
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const requestOptions: RequestOptions = {
      method,
      protocol: url.protocol,
      hostname: bareHost(url),
      port: testPort ?? (url.port === '' ? undefined : Number(url.port)),
      path: url.pathname + url.search,
      headers: requestHeaders(options, body),
      lookup,
      agent: false,
    };
    const req = send(requestOptions, (res) => {
      const status = res.statusCode ?? 0;
      const location = res.headers.location;
      if (REDIRECTS.has(status) && location !== undefined) {
        res.resume();
        done({ ok: 'redirect', location, status });
        req.destroy();
        return;
      }
      readBody(res, url.href, options.maxBytes, req, done);
    });
    const onAbort = () => {
      done(failure('timeout'));
      req.destroy();
    };
    signal.addEventListener('abort', onAbort);
    if (signal.aborted) onAbort();
    req.on('error', (error: NodeJS.ErrnoException) => {
      done(failure(error.code === BLOCKED_CODE ? 'blocked-address' : 'network'));
    });
    req.end(body);
  });
}

export async function safeFetch(
  url: string,
  options: SafeFetchOptions,
  deps: SafeFetchDeps = {},
): Promise<SafeFetchResult> {
  const isPublic = deps.isAllowed ?? isPublicAddress;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, options.timeoutMs);
  let method = options.method;
  let body = method === 'GET' || method === 'DELETE' ? undefined : options.body;
  let exception = options.allowPrivateHost?.toLowerCase();
  let hopOptions = options;
  let current = checkUrl(url, undefined, true);
  try {
    for (let redirects = 0; ; redirects++) {
      if (current === undefined) return failure('bad-url');
      const host = bareHost(current);
      if (exception !== undefined && host.toLowerCase() !== exception) {
        // Another host: no exception any more, and the credentials stay behind.
        exception = undefined;
        hopOptions = { ...hopOptions, headers: withoutAuthorization(hopOptions.headers) };
      }
      if (current.protocol === 'http:' && !options.allowHttp && exception === undefined) {
        return failure('bad-url');
      }
      const isAllowed = addressCheckFor(host, exception, isPublic);
      if (isIP(host) !== 0 && !isAllowed(host)) return failure('blocked-address');
      const lookup = guardedLookup(deps.lookup ?? dnsLookup, isAllowed);
      const hop = await requestOnce(
        current,
        method,
        body,
        hopOptions,
        lookup,
        deps.testPort,
        controller.signal,
      );
      if (hop.ok !== 'redirect') return hop;
      if (redirects >= options.maxRedirects) return failure('too-many-redirects');
      if (hop.status === 303) {
        method = 'GET';
        body = undefined;
      }
      current = checkUrl(hop.location, current.href, true);
    }
  } finally {
    clearTimeout(timer);
  }
}

function withoutAuthorization(
  headers: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers ?? {}).filter(([name]) => name.toLowerCase() !== 'authorization'),
  );
}

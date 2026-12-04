// Tests safeFetch against a local node:http server only; no test reaches a real address (ADR-030).
import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo, LookupFunction } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { USER_AGENT, safeFetch } from './safe-fetch.ts';
import type { SafeFetchOptions } from './safe-fetch.ts';

interface Seen {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

let server: Server;
let port = 0;
let seen: Seen[] = [];

const PAGE: SafeFetchOptions = {
  method: 'GET',
  allowHttp: true,
  maxRedirects: 5,
  timeoutMs: 10_000,
  maxBytes: 5_000_000,
};
const toLocal: LookupFunction = (_host, _options, callback) => {
  callback(null, [{ address: '127.0.0.1', family: 4 }]);
};
const local = () => ({ isAllowed: () => true, lookup: toLocal, testPort: port });
const text = (body: Uint8Array) => new TextDecoder().decode(body);

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const url = req.url ?? '/';
      seen.push({
        method: req.method ?? '',
        url,
        headers: req.headers,
        body: Buffer.concat(chunks).toString(),
      });
      const hop = /^\/hop\/(\d+)$/.exec(url);
      if (hop) {
        const left = Number(hop[1]);
        if (left === 0) res.end('angekommen');
        else res.writeHead(302, { Location: `/hop/${String(left - 1)}` }).end();
      } else if (url === '/big') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(Buffer.alloc(6_000_000, 97));
      } else if (url === '/slow') {
        res.writeHead(200);
        res.write('anfang');
      } else if (url === '/gzip') {
        res.writeHead(200, {
          'Content-Encoding': 'gzip',
          'Content-Type': 'text/html; charset=utf-8',
        });
        res.end(gzipSync('<p>entpackt</p>'));
      } else if (url === '/compress') {
        res.writeHead(200, { 'Content-Encoding': 'compress' }).end('x');
      } else if (url === '/cookie') {
        res.writeHead(302, { Location: '/plain', 'Set-Cookie': 'sitzung=geheim; Path=/' }).end();
      } else if (url === '/see-other') {
        res.writeHead(303, { Location: '/plain' }).end();
      } else if (url === '/to-other') {
        res.writeHead(302, { Location: 'http://other.test/plain' }).end();
      } else if (url === '/elsewhere') {
        res.writeHead(302, { Location: 'ftp://rezept.test/datei' }).end();
      } else {
        res.writeHead(200, { 'Content-Type': 'text/plain' }).end('hallo');
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) =>
    server.close(() => {
      resolve();
    }),
  );
});

beforeEach(() => {
  seen = [];
});

describe('safeFetch', () => {
  it('returns status, final address, type and body', async () => {
    const result = await safeFetch('http://rezept.test/plain?a=1', PAGE, local());
    expect(result).toMatchObject({
      ok: true,
      status: 200,
      url: 'http://rezept.test/plain?a=1',
      contentType: 'text/plain',
    });
    if (result.ok) expect(text(result.body)).toBe('hallo');
    expect(seen[0]?.headers['user-agent']).toBe(USER_AGENT);
    expect(seen[0]?.headers['accept-encoding']).toBe('identity');
  });

  it('follows five redirects but not six', async () => {
    const five = await safeFetch('http://rezept.test/hop/5', PAGE, local());
    expect(five).toMatchObject({ ok: true, url: 'http://rezept.test/hop/0' });
    if (five.ok) expect(text(five.body)).toBe('angekommen');
    expect(await safeFetch('http://rezept.test/hop/6', PAGE, local())).toEqual({
      ok: false,
      reason: 'too-many-redirects',
    });
    const none = await safeFetch('http://rezept.test/hop/1', { ...PAGE, maxRedirects: 0 }, local());
    expect(none).toEqual({ ok: false, reason: 'too-many-redirects' });
  });

  it('stops reading at the size limit', async () => {
    expect(await safeFetch('http://rezept.test/big', PAGE, local())).toEqual({
      ok: false,
      reason: 'too-large',
    });
  });

  it('gives up after the time limit', async () => {
    const result = await safeFetch('http://rezept.test/slow', { ...PAGE, timeoutMs: 200 }, local());
    expect(result).toEqual({ ok: false, reason: 'timeout' });
  });

  it('unpacks gzip and rejects unknown encodings', async () => {
    const result = await safeFetch('http://rezept.test/gzip', PAGE, local());
    expect(result.ok && text(result.body)).toBe('<p>entpackt</p>');
    expect(await safeFetch('http://rezept.test/gzip', { ...PAGE, maxBytes: 5 }, local())).toEqual({
      ok: false,
      reason: 'too-large',
    });
    expect(await safeFetch('http://rezept.test/compress', PAGE, local())).toEqual({
      ok: false,
      reason: 'bad-encoding',
    });
  });

  it('never sends cookies, not even after Set-Cookie or from the caller', async () => {
    const options = { ...PAGE, headers: { Cookie: 'a=b', Accept: 'text/html' } };
    const result = await safeFetch('http://rezept.test/cookie', options, local());
    expect(result.ok).toBe(true);
    expect(seen.map((s) => s.url)).toEqual(['/cookie', '/plain']);
    expect(seen.every((s) => s.headers.cookie === undefined)).toBe(true);
    expect(seen[0]?.headers.accept).toBe('text/html');
  });

  it('sends the own user agent of the caller instead of the default, never one from the headers', async () => {
    const options = { ...PAGE, userAgent: 'Smutje/1.2.3', headers: { 'user-agent': 'fremd' } };
    await safeFetch('http://rezept.test/plain', options, local());
    expect(seen[0]?.headers['user-agent']).toBe('Smutje/1.2.3');
  });

  it('turns POST into GET without body on 303', async () => {
    const options: SafeFetchOptions = { ...PAGE, method: 'POST', body: '{"a":1}' };
    await safeFetch('http://rezept.test/see-other', options, local());
    expect(seen.map((s) => [s.method, s.body])).toEqual([
      ['POST', '{"a":1}'],
      ['GET', ''],
    ]);
  });

  it('sends PATCH with its body and DELETE without one (Google Calendar, T6)', async () => {
    await safeFetch(
      'http://rezept.test/plain',
      { ...PAGE, method: 'PATCH', body: '{"b":2}' },
      local(),
    );
    await safeFetch('http://rezept.test/plain', { ...PAGE, method: 'DELETE', body: 'x' }, local());
    expect(seen.map((s) => [s.method, s.body])).toEqual([
      ['PATCH', '{"b":2}'],
      ['DELETE', ''],
    ]);
  });

  it('checks the address of every redirect', async () => {
    const result = await safeFetch('http://rezept.test/elsewhere', PAGE, local());
    expect(result).toEqual({ ok: false, reason: 'bad-url' });
  });

  it('blocks local addresses by default before any request', async () => {
    expect(await safeFetch(`http://127.0.0.1:${String(port)}/`, PAGE)).toEqual({
      ok: false,
      reason: 'bad-url',
    });
    expect(await safeFetch('http://127.0.0.1:80/', PAGE)).toEqual({
      ok: false,
      reason: 'blocked-address',
    });
    expect(await safeFetch('http://[::1]/', PAGE)).toEqual({
      ok: false,
      reason: 'blocked-address',
    });
    expect(await safeFetch('http://[::ffff:127.0.0.1]/', PAGE)).toEqual({
      ok: false,
      reason: 'blocked-address',
    });
    expect(seen).toEqual([]);
  });

  it('blocks a name that resolves to an internal address', async () => {
    const internal: LookupFunction = (_host, _options, callback) => {
      callback(null, [{ address: '10.0.0.5', family: 4 }]);
    };
    const mixed: LookupFunction = (_host, _options, callback) => {
      callback(null, [
        { address: '8.8.8.8', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]);
    };
    for (const lookup of [internal, mixed]) {
      const result = await safeFetch('http://rezept.test/', PAGE, { lookup, testPort: port });
      expect(result).toEqual({ ok: false, reason: 'blocked-address' });
    }
    expect(seen).toEqual([]);
  });

  it('reports a failed lookup as a network error', async () => {
    const failing: LookupFunction = (_host, _options, callback) => {
      callback(Object.assign(new Error('not found'), { code: 'ENOTFOUND' }), '', 0);
    };
    expect(await safeFetch('https://rezept.test/', PAGE, { lookup: failing })).toEqual({
      ok: false,
      reason: 'network',
    });
  });

  it.each([
    'ftp://rezept.test/',
    'https://user:pw@rezept.test/',
    'https://rezept.test:8443/',
    'kein link',
    'javascript:alert(1)',
  ])('rejects %s as bad-url', async (url) => {
    expect(await safeFetch(url, PAGE)).toEqual({ ok: false, reason: 'bad-url' });
  });

  it('rejects http without allowHttp', async () => {
    const result = await safeFetch('http://rezept.test/', { ...PAGE, allowHttp: false }, local());
    expect(result).toEqual({ ok: false, reason: 'bad-url' });
    expect(seen).toEqual([]);
  });

  describe('home network exception (CalDAV, T7)', () => {
    // The local test server stands in for a public address; which private address is allowed for
    // which host is tested in `address.test.ts`, here only what safeFetch does with the exception.
    const hosts: LookupFunction = (host, _options, callback) => {
      const address = host === 'other.lan' ? '192.168.1.5' : '127.0.0.1';
      callback(null, [{ address, family: 4 }]);
    };
    const deps = () => ({
      isAllowed: (ip: string) => ip === '127.0.0.1',
      lookup: hosts,
      testPort: port,
    });
    const DAV: SafeFetchOptions = {
      method: 'PROPFIND',
      headers: { Authorization: 'Basic ZXJmdW5kZW46Z2VoZWlt', Depth: '0' },
      body: '<propfind/>',
      allowHttp: false,
      maxRedirects: 2,
      timeoutMs: 10_000,
      maxBytes: 5_000_000,
      allowPrivateHost: 'nas.local',
    };

    it('sends PROPFIND with body and credentials over http only to the allowed host', async () => {
      const result = await safeFetch('http://nas.local/plain', DAV, deps());
      expect(result.ok).toBe(true);
      expect(seen.map((s) => [s.method, s.body, s.headers.authorization])).toEqual([
        ['PROPFIND', '<propfind/>', 'Basic ZXJmdW5kZW46Z2VoZWlt'],
      ]);
      expect(await safeFetch('http://other.test/plain', DAV, deps())).toEqual({
        ok: false,
        reason: 'bad-url',
      });
      expect(seen).toHaveLength(1);
    });

    it('blocks a private address of another host', async () => {
      const result = await safeFetch('https://other.lan/', DAV, deps());
      expect(result).toEqual({ ok: false, reason: 'blocked-address' });
      expect(seen).toEqual([]);
    });

    it('loses the exception and the credentials on a redirect to another host', async () => {
      // http is no longer allowed on the other host
      expect(await safeFetch('http://nas.local/to-other', DAV, deps())).toEqual({
        ok: false,
        reason: 'bad-url',
      });
      seen = [];
      await safeFetch('http://nas.local/to-other', { ...DAV, allowHttp: true }, deps());
      expect(seen.map((s) => [s.url, s.headers.authorization])).toEqual([
        ['/to-other', 'Basic ZXJmdW5kZW46Z2VoZWlt'],
        ['/plain', undefined],
      ]);
    });
  });
});

// Checks routing, limits per route, binary and form bodies and error answers of the API handler with a real server on port 0 (ARCHITECTURE.md §11, §12).
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiHandler, MAX_JSON_BYTES, matchRoute, type Route } from './router.ts';

const routes: readonly Route[] = [
  {
    method: 'GET',
    pattern: '/api/x/:id',
    handler: (request) => ({ status: 200, body: request.params }),
  },
  { method: 'DELETE', pattern: '/api/x/:id', handler: () => ({ status: 204 }) },
  {
    method: 'POST',
    pattern: '/api/echo',
    handler: (request) => ({
      status: 200,
      body: { body: request.body, q: request.query.get('q') },
    }),
  },
  {
    method: 'POST',
    pattern: '/api/bytes',
    body: { kind: 'binary', maxBytes: 16 },
    handler: (request) => ({
      status: 200,
      body: { bytes: request.body instanceof Uint8Array ? Array.from(request.body) : null },
    }),
  },
  {
    method: 'POST',
    pattern: '/api/form',
    body: { kind: 'form', maxBytes: 64 },
    handler: (request) => ({ status: 200, body: { form: request.body } }),
  },
  {
    method: 'POST',
    pattern: '/api/big',
    body: { kind: 'json', maxBytes: 28_000_000 },
    handler: (request) => ({ status: 200, body: { length: String(request.body).length } }),
  },
  {
    method: 'GET',
    pattern: '/api/image',
    handler: () => ({
      status: 200,
      body: new Uint8Array([0xff, 0xd8, 0xff]),
      headers: { 'Content-Type': 'image/jpeg' },
    }),
  },
  {
    method: 'GET',
    pattern: '/api/boom',
    handler: () => {
      throw new Error('boom');
    },
  },
];

let server: Server;
let origin: string;

beforeAll(async () => {
  server = createServer((request, response) => void createApiHandler(routes)(request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

function post(
  path: string,
  body: string | Uint8Array<ArrayBuffer>,
  type = 'application/json',
): Promise<Response> {
  return fetch(origin + path, { method: 'POST', body, headers: { 'Content-Type': type } });
}

describe('matchRoute', () => {
  it('does not match a trailing slash or an empty parameter', () => {
    expect(matchRoute(routes, 'GET', '/api/x/')).toBe('not-found');
    expect(matchRoute(routes, 'GET', '/api/x/a/')).toBe('not-found');
  });

  it('lists the allowed methods', () => {
    expect(matchRoute(routes, 'PUT', '/api/x/a')).toEqual({ allow: ['GET', 'DELETE'] });
  });
});

describe('createApiHandler', () => {
  it('decodes parameters and answers with JSON that is never cached', async () => {
    const response = await fetch(`${origin}/api/x/a%20b`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ id: 'a b' });
  });

  it('sends bytes as they are, with their type and never cached', async () => {
    const response = await fetch(`${origin}/api/image`);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff]);
  });

  it('answers 400 for a parameter that cannot be decoded', async () => {
    const response = await fetch(`${origin}/api/x/%E0%A4%A`);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'bad-request' });
  });

  it('answers 404 for an unknown path', async () => {
    const response = await fetch(`${origin}/api/nothing`);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'not-found' });
  });

  it('answers 405 with Allow for a wrong method', async () => {
    const response = await fetch(`${origin}/api/x/a`, { method: 'PUT' });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, DELETE');
    expect(await response.json()).toEqual({ error: 'method-not-allowed' });
  });

  it('sends no content for a body of undefined', async () => {
    const response = await fetch(`${origin}/api/x/a`, { method: 'DELETE' });
    expect(response.status).toBe(204);
    expect(response.headers.get('content-type')).toBeNull();
    expect(await response.text()).toBe('');
  });

  it('passes the JSON body and the query to the handler', async () => {
    const response = await post('/api/echo?q=1', '{"a":[1,2]}', 'application/json; charset=utf-8');
    expect(await response.json()).toEqual({ body: { a: [1, 2] }, q: '1' });
  });

  it('answers 415 without a JSON content type', async () => {
    const response = await post('/api/echo', '{}', 'text/plain');
    expect(response.status).toBe(415);
    expect(await response.json()).toEqual({ error: 'unsupported-media-type' });
  });

  it('answers 413 above the limit', async () => {
    const response = await post('/api/echo', `"${'a'.repeat(MAX_JSON_BYTES - 1)}"`);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'too-large' });
  });

  it('accepts a body of exactly the limit', async () => {
    const response = await post('/api/echo', `"${'a'.repeat(MAX_JSON_BYTES - 2)}"`);
    expect(response.status).toBe(200);
  });

  it('answers 413 for a streamed body above the limit', async () => {
    const chunk = new Uint8Array(64 * 1024).fill(0x20);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent > MAX_JSON_BYTES) controller.close();
        else controller.enqueue(chunk);
        sent += chunk.length;
      },
    });
    const response = await fetch(`${origin}/api/echo`, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json' },
      duplex: 'half',
    } as RequestInit);
    expect(response.status).toBe(413);
  });

  it('hands a binary body to the handler as bytes', async () => {
    const response = await post(
      '/api/bytes',
      new Uint8Array([1, 2, 255]),
      'application/octet-stream',
    );
    expect(await response.json()).toEqual({ bytes: [1, 2, 255] });
  });

  it('answers 415 for a binary route without octet-stream', async () => {
    const response = await post('/api/bytes', '{}');
    expect(response.status).toBe(415);
  });

  it('answers 413 above the limit of a binary route', async () => {
    const response = await post('/api/bytes', new Uint8Array(17), 'application/octet-stream');
    expect(response.status).toBe(413);
  });

  it('hands a form to the handler as fields', async () => {
    const response = await post(
      '/api/form',
      'grant_type=refresh_token&client_id=smc_a%2Bb&__proto__=x',
      'application/x-www-form-urlencoded',
    );
    // Parsed from text, so that `__proto__` is a plain field on both sides.
    expect(await response.text()).toBe(
      '{"form":{"grant_type":"refresh_token","client_id":"smc_a+b","__proto__":"x"}}',
    );
  });

  it.each([
    ['JSON', '{"grant_type":"x"}', 'application/json'],
    ['a key twice', 'a=1&a=2', 'application/x-www-form-urlencoded'],
  ])('answers 400 invalid_request for a form route with %s', async (_, body, type) => {
    const response = await post('/api/form', body, type);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_request' });
  });

  it('answers 413 above the limit of a form route', async () => {
    const response = await post(
      '/api/form',
      `a=${'x'.repeat(64)}`,
      'application/x-www-form-urlencoded',
    );
    expect(response.status).toBe(413);
  });

  it('takes 2 MB on a JSON route with a higher limit', async () => {
    const response = await post('/api/big', `"${'a'.repeat(2_000_000)}"`);
    expect(await response.json()).toEqual({ length: 2_000_000 });
  });

  it('answers 400 for broken JSON', async () => {
    const response = await post('/api/echo', '{"a":');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'bad-json' });
  });

  it('answers 500 when a handler throws and logs the exception', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await fetch(`${origin}/api/boom`);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'internal' });
    expect(log).toHaveBeenCalledWith(new Error('boom'));
    log.mockRestore();
  });
});

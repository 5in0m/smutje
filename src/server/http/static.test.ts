// Checks file types, cache headers and path traversal of the static file handler (ARCHITECTURE.md §11, §12).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaticHandler } from './static.ts';

let folder: string;
let server: Server;
let port: number;

beforeAll(async () => {
  folder = mkdtempSync(path.join(tmpdir(), 'smutje-static-'));
  const root = path.join(folder, 'site');
  mkdirSync(path.join(root, 'assets'), { recursive: true });
  writeFileSync(path.join(root, 'index.html'), '<h1>Smutje</h1>');
  writeFileSync(path.join(root, 'assets', 'app.js'), 'console.log(1);');
  writeFileSync(path.join(root, 'bild.png'), 'png');
  writeFileSync(path.join(root, 'sw.js'), 'self;');
  writeFileSync(path.join(root, 'manifest.webmanifest'), '{}');
  mkdirSync(path.join(root, 'wasm'));
  writeFileSync(path.join(root, 'wasm', 'zxing_reader.wasm'), 'wasm');
  writeFileSync(path.join(root, 'geheim.env'), 'SECRET=1');
  // a file next to the root that traversal must not reach
  writeFileSync(path.join(folder, 'package.json'), '{}');
  server = createServer((request, response) => void createStaticHandler(root)(request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  rmSync(folder, { recursive: true, force: true });
});

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** Sends the path exactly as written; `fetch` would normalize `..` away. */
function get(urlPath: string, method = 'GET'): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: '127.0.0.1', port, path: urlPath, method }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => (body += chunk));
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body });
      });
    });
    request.on('error', reject);
    request.end();
  });
}

describe('createStaticHandler', () => {
  it.each([
    ['/', 'text/html; charset=utf-8', 'no-cache'],
    ['/index.html', 'text/html; charset=utf-8', 'no-cache'],
    ['/assets/app.js', 'text/javascript; charset=utf-8', 'public, max-age=31536000, immutable'],
    ['/bild.png', 'image/png', 'public, max-age=3600'],
    ['/sw.js', 'text/javascript; charset=utf-8', 'no-cache'],
    ['/manifest.webmanifest', 'application/manifest+json', 'no-cache'],
    ['/wasm/zxing_reader.wasm', 'application/wasm', 'public, max-age=3600'],
  ])('serves %s as %s with cache %s', async (urlPath, type, cache) => {
    const answer = await get(urlPath);
    expect(answer.status).toBe(200);
    expect(answer.headers['content-type']).toBe(type);
    expect(answer.headers['cache-control']).toBe(cache);
  });

  it('serves index.html for addresses of the interface', async () => {
    const answer = await get('/rezepte/123?x=1');
    expect(answer.status).toBe(200);
    expect(answer.body).toBe('<h1>Smutje</h1>');
    expect(answer.headers['cache-control']).toBe('no-cache');
  });

  it.each(['/../package.json', '/%2e%2e/package.json', '/assets/..%2f..%2fpackage.json', '/a%00b'])(
    'does not serve %s',
    async (urlPath) => {
      const answer = await get(urlPath);
      expect(answer.status).toBe(404);
      expect(answer.body).toBe('Not found');
    },
  );

  it('does not serve files of unknown type', async () => {
    expect((await get('/geheim.env')).status).toBe(404);
  });

  it('answers 404 for a missing file', async () => {
    expect((await get('/assets/gibt-es-nicht.js')).status).toBe(404);
  });

  it('answers 400 for a path that cannot be decoded', async () => {
    expect((await get('/%E0%A4%A.js')).status).toBe(400);
  });

  it('answers HEAD without content', async () => {
    const answer = await get('/assets/app.js', 'HEAD');
    expect(answer.status).toBe(200);
    expect(answer.headers['content-length']).toBe('15');
    expect(answer.body).toBe('');
  });

  it('answers 405 for POST', async () => {
    const answer = await get('/', 'POST');
    expect(answer.status).toBe(405);
    expect(answer.headers.allow).toBe('GET, HEAD');
  });
});

// Serves the built interface (dist/) safely: only inside the root, only known file types (ARCHITECTURE.md §11, ADR-003).
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

const mimeTypes: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm', // barcode reader (ADR-026)
};

function sendText(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(text);
}

function cacheControl(urlPath: string, file: string): string {
  const name = path.basename(file);
  if (name === 'index.html') return 'no-cache';
  // A new service worker and manifest must reach the browser at once (ADR-017).
  if (path.dirname(urlPath) === '/' && (name === 'sw.js' || name === 'manifest.webmanifest')) {
    return 'no-cache';
  }
  if (urlPath.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  return 'public, max-age=3600';
}

/** Maps a decoded URL path to a file inside `root`, or `undefined` if it must not be served. */
export function resolveFile(root: string, urlPath: string): string | undefined {
  if (urlPath.includes('\0')) return undefined;
  const last = urlPath.slice(urlPath.lastIndexOf('/') + 1);
  const wanted = last.includes('.') ? urlPath : '/index.html';
  const file = path.resolve(root, `.${wanted}`);
  if (!file.startsWith(root + path.sep)) return undefined;
  return Object.hasOwn(mimeTypes, path.extname(file)) ? file : undefined;
}

export function createStaticHandler(
  root: string,
): (request: IncomingMessage, response: ServerResponse) => Promise<void> {
  const base = path.resolve(root);
  return async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Method not allowed');
      return;
    }
    let urlPath: string;
    try {
      urlPath = decodeURIComponent((request.url ?? '/').split('?')[0] ?? '/');
    } catch {
      sendText(response, 400, 'Bad request');
      return;
    }
    const file = resolveFile(base, urlPath);
    const info = file === undefined ? undefined : await stat(file).catch(() => undefined);
    if (file === undefined || info?.isFile() !== true) {
      sendText(response, 404, 'Not found');
      return;
    }
    response.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(file)] ?? 'application/octet-stream',
      'Content-Length': String(info.size),
      'Cache-Control': cacheControl(urlPath, file),
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    await pipeline(createReadStream(file), response);
  };
}

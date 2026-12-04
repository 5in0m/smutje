// One HTTP server for interface and API: security headers on every answer, /api/ and the OAuth metadata under /.well-known/ to the routes, the rest to dist/ (ADR-003, ADR-052).
import { createServer, type Server } from 'node:http';
import { securityHeaders } from './http/headers.ts';
import { createApiHandler, type Route } from './http/router.ts';
import { createStaticHandler } from './http/static.ts';

/** Paths the routes answer; the static files would answer them with `index.html`. */
const isApiPath = (url: string): boolean =>
  url.startsWith('/api/') || url.startsWith('/.well-known/oauth-');

export function createAppServer(options: { routes: readonly Route[]; staticRoot: string }): Server {
  const api = createApiHandler(options.routes);
  const files = createStaticHandler(options.staticRoot);
  return createServer((request, response) => {
    for (const [name, value] of Object.entries(securityHeaders)) response.setHeader(name, value);
    const handle = isApiPath(request.url ?? '/') ? api : files;
    handle(request, response).catch((reason: unknown) => {
      // A client that went away while a file was sent ends up here as well.
      if (response.headersSent) {
        response.destroy();
        return;
      }
      console.error(reason);
      response
        .writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
        .end('Internal error');
    });
  });
}

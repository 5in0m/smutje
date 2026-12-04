// Checks that every answer of the server carries all security headers and reaches the right handler (ARCHITECTURE.md §11).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppServer } from './app.ts';
import { securityHeaders } from './http/headers.ts';
import { healthRoutes } from './routes/health.ts';

let root: string;
let server: Server;
let origin: string;

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'smutje-app-'));
  writeFileSync(path.join(root, 'index.html'), '<h1>Smutje</h1>');
  server = createAppServer({ routes: healthRoutes, staticRoot: root });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  rmSync(root, { recursive: true, force: true });
});

describe('createAppServer', () => {
  it.each([
    ['/api/health', 200],
    ['/api/gibt-es-nicht', 404],
    ['/', 200],
    ['/rezepte/1', 200],
    ['/gibt-es-nicht.js', 404],
  ])('puts all security headers on %s', async (urlPath, status) => {
    const response = await fetch(origin + urlPath);
    expect(response.status).toBe(status);
    for (const [name, value] of Object.entries(securityHeaders)) {
      expect(response.headers.get(name), name).toBe(value);
    }
  });

  it('sends /api/ to the routes and the rest to the files', async () => {
    expect(await (await fetch(`${origin}/api/health`)).json()).toEqual({ ok: true });
    expect(await (await fetch(`${origin}/`)).text()).toBe('<h1>Smutje</h1>');
  });
});

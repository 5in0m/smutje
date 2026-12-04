// Tests vite.config.ts: the proxy keeps the Host of the browser, because the server checks it against the Origin, the terminal is not cleared, and the build serves the barcode reader's WebAssembly itself, without a CDN, and the build knows version and source address from package.json (ADR-003, ADR-004, ADR-026, ADR-066).
import { readFileSync } from 'node:fs';
import { createServer as createHttpServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { build, createServer, resolveConfig, type Rolldown } from 'vite';
import { ZXING_WASM_PATH } from '../src/ui/scan/wasm-path.ts';

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

/** A stand-in for the API server that answers with the Host and Origin it received. */
async function startFakeApi(): Promise<number> {
  const api = createHttpServer((request, response) => {
    const seen: IncomingHttpHeaders = request.headers;
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ host: seen.host, origin: seen.origin }));
  });
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
  stops.push(
    () =>
      new Promise((resolve) => {
        api.close(() => {
          resolve();
        });
      }),
  );
  return (api.address() as AddressInfo).port;
}

it('forwards the Host and the Origin of the browser unchanged to the API server', async () => {
  const apiPort = await startFakeApi();
  // vite.config.ts reads the port while it loads.
  process.env.SMUTJE_DEV_API_PORT = String(apiPort);
  const dev = await createServer({
    configFile: 'vite.config.ts',
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, ws: false },
  }).finally(() => {
    delete process.env.SMUTJE_DEV_API_PORT;
  });
  stops.push(() => dev.close());
  await dev.listen();
  const devPort = (dev.httpServer?.address() as AddressInfo).port;
  const browserHost = `127.0.0.1:${String(devPort)}`;

  const response = await fetch(`http://${browserHost}/api/anything`, {
    method: 'POST',
    headers: { Origin: `http://${browserHost}`, 'Content-Type': 'application/json' },
    body: '{}',
  });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    host: browserHost,
    origin: `http://${browserHost}`,
  });
});

it('does not clear the terminal, so that the setup code stays visible', async () => {
  const config = await resolveConfig({ configFile: 'vite.config.ts' }, 'serve');
  expect(config.clearScreen).toBe(false);
});

it('takes version and source address from package.json into the build', async () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  const config = await resolveConfig({ configFile: 'vite.config.ts' }, 'build');
  expect(config.define?.__APP_VERSION__).toBe(JSON.stringify(pkg.version));
  expect(config.define?.__SOURCE_URL__).toMatch(/^"https:\/\//);
});

it('puts the WebAssembly of the barcode reader into the build and no CDN address', async () => {
  const result = await build({
    configFile: 'vite.config.ts',
    logLevel: 'silent',
    build: { write: false },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as Rolldown.RolldownOutput[];
  const files = outputs.flatMap((output) => output.output);
  const text = files
    .map((file) =>
      file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : '',
    )
    .join('\n');
  expect(files.map((file) => file.fileName)).toContain(ZXING_WASM_PATH.slice(1));
  expect(text).toContain('/wasm/');
  expect(text).not.toMatch(/jsdelivr|unpkg/);
  // A whole production build takes longer than the default limit of 5 seconds.
}, 120_000);

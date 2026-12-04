// Build of interface (dist/) and server (dist-server/), dev proxy and unit test configuration (ADR-001, ADR-003).
import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import type { Plugin } from 'vite';
import { configDefaults, defineConfig } from 'vitest/config';
import { serviceWorker } from './scripts/vite-sw.ts';
import { contentSecurityPolicy } from './src/server/http/csp.ts';
import { ZXING_WASM_PATH } from './src/ui/scan/wasm-path.ts';

/** Adds the CSP `<meta>` tag to the production build; the dev server needs inline code. */
function cspMeta(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy },
        injectTo: 'head-prepend',
      },
    ],
  };
}

const wasmSource = new URL(
  './node_modules/zxing-wasm/dist/reader/zxing_reader.wasm',
  import.meta.url,
);
// zxing-wasm writes a jsDelivr address as the default place of its .wasm file into its code.
const CDN_LOCATE = /`https:\/\/fastly\.jsdelivr\.net\/npm\/zxing-wasm@[^`]*\/(\$\{\w+\})`/g;

/** Serves the .wasm of the barcode reader (ADR-026) from the own origin and removes the CDN default from the code. */
function zxingWasm(): Plugin {
  return {
    name: 'zxing-wasm',
    transform(code, id) {
      if (!/[\\/](zxing-wasm|barcode-detector)[\\/]/.test(id) || !code.includes('jsdelivr')) {
        return null;
      }
      return { code: code.replace(CDN_LOCATE, '`/wasm/$1`'), map: null };
    },
    buildStart() {
      if (this.environment.config.consumer !== 'client' || this.environment.mode !== 'build')
        return;
      this.emitFile({
        type: 'asset',
        fileName: ZXING_WASM_PATH.slice(1),
        source: readFileSync(wasmSource),
      });
    },
    configureServer(server) {
      server.middlewares.use(ZXING_WASM_PATH, (_request, response) => {
        response.setHeader('Content-Type', 'application/wasm');
        response.end(readFileSync(wasmSource));
      });
    },
  };
}

/** Version and repository from package.json, shown on the settings page (AGPL §13, ADR-066). */
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
  repository?: { url?: string };
};

export default defineConfig(({ isSsrBuild }) => ({
  // AGPL §13: the app names its version and links its source code (ADR-066).
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __SOURCE_URL__: JSON.stringify(pkg.repository?.url ?? ''),
  },
  plugins: [svelte(), cspMeta(), zxingWasm(), serviceWorker()],
  build: isSsrBuild
    ? {
        outDir: 'dist-server',
        copyPublicDir: false,
        rolldownOptions: { input: { main: 'src/server/main.ts', cli: 'src/server/cli.ts' } },
      }
    : {
        assetsInlineLimit: 0,
        // The service worker is a second entry, written to the root as sw.js (ADR-017).
        rolldownOptions: {
          input: { index: 'index.html', sw: 'src/ui/sw/sw.ts' },
          output: {
            entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
          },
        },
      },
  // Bundle every package (zod) into the server; `node:` modules stay external.
  ssr: { noExternal: true },
  // Vite would wipe the terminal at start and with it the line "Setup code:" of the API server.
  clearScreen: false,
  server: {
    // `pnpm dev` runs the API server on this port (scripts/dev.ts).
    // changeOrigin stays off: the server compares the Origin of a write with the Host (ADR-004).
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.SMUTJE_DEV_API_PORT ?? '8787'}`,
        changeOrigin: false,
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'eslint/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Session worktrees live in .claude/worktrees/; their tests belong to their own runs.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
}));

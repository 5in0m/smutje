// Server for the browser tests: the built app on the given port with a fresh data folder .data-e2e/,
// a fixed made-up data key and setup code (ARCHITECTURE.md §12, ADR-004, ADR-007).
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';

const port = process.argv[2];
if (port === undefined || !/^\d+$/.test(port)) {
  console.error('usage: node scripts/e2e-server.ts <port>');
  process.exit(1);
}

rmSync('.data-e2e', { recursive: true, force: true });

const server = spawn(process.execPath, ['dist-server/main.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    SMUTJE_PORT: port,
    SMUTJE_HOST: '127.0.0.1',
    SMUTJE_DATA_DIR: '.data-e2e',
    SMUTJE_STATIC_DIR: 'dist',
    SMUTJE_DATA_KEY: 'A'.repeat(43),
    SMUTJE_SETUP_CODE: 'TEST-TEST-2345-6789',
    // OAuth for MCP is on only with a public address (ADR-052); the tests use the own one.
    SMUTJE_PUBLIC_URL: `http://127.0.0.1:${port}`,
  },
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.kill(signal));
}
server.on('exit', (code, signal) => {
  process.exit(code ?? (signal === null ? 0 : 1));
});

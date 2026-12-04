// `pnpm dev`: API server with restart on change and Vite with its proxy to it; one ends, both end (ADR-003).
// The API port is 8787 unless `SMUTJE_DEV_API_PORT` says otherwise; vite.config.ts reads the same variable.
// Without SMUTJE_DATA_KEY the server gets the development key from data/dev-key.txt (ADR-007).
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { devDataKey } from './dev-key.ts';

const apiPort = process.env.SMUTJE_DEV_API_PORT ?? '8787';

/** `node --watch` keeps waiting when the port is taken; better to say so right away. */
async function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => {
      resolve(false);
    });
    probe.listen(port, '127.0.0.1', () => {
      probe.close(() => {
        resolve(true);
      });
    });
  });
}

if (!/^\d+$/.test(apiPort) || !(await portIsFree(Number(apiPort)))) {
  console.error(
    `Port ${apiPort} for the API server is not free. Choose another one: SMUTJE_DEV_API_PORT=8788 pnpm dev`,
  );
  process.exit(1);
}

const children: ChildProcess[] = [
  spawn(process.execPath, ['--watch', 'src/server/main.ts'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      SMUTJE_PORT: apiPort,
      SMUTJE_DATA_KEY: process.env.SMUTJE_DATA_KEY ?? devDataKey(),
    },
  }),
  // Own arguments such as `--host` go to Vite unchanged; Vite says itself if it does not know one.
  spawn('pnpm', ['exec', 'vite', ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, SMUTJE_DEV_API_PORT: apiPort },
  }),
];

let stopping = false;
function stopAll(code: number): void {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
}

for (const child of children) {
  child.on('exit', (code) => {
    stopAll(code ?? 0);
  });
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopAll(0);
  });
}

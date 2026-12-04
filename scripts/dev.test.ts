// Tests that `pnpm dev` hands its own arguments (e.g. `--host`) on to Vite unchanged (ADR-003).
// A stand-in `pnpm` on the PATH records what it is asked to run; the API server child is stopped when it ends.
import { spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => {
        resolve(port);
      });
    });
  });
}

/** Runs `scripts/dev.ts` with `args` and returns the arguments the stand-in `pnpm` received. */
async function viteArguments(args: string[]): Promise<string[]> {
  const folder = mkdtempSync(join(tmpdir(), 'smutje-dev-test-'));
  folders.push(folder);
  const record = join(folder, 'args.txt');
  const fake = join(folder, 'pnpm');
  writeFileSync(fake, `#!/bin/sh\nprintf '%s\\n' "$@" > "${record}"\n`);
  chmodSync(fake, 0o755);
  const child = spawn(process.execPath, ['scripts/dev.ts', ...args], {
    stdio: 'ignore',
    env: {
      ...process.env,
      PATH: `${folder}:${process.env.PATH ?? ''}`,
      SMUTJE_DEV_API_PORT: String(await freePort()),
      SMUTJE_DATA_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      SMUTJE_DATA_DIR: join(folder, 'data'),
    },
  });
  await new Promise<void>((resolve) =>
    child.once('exit', () => {
      resolve();
    }),
  );
  return readFileSync(record, 'utf8').trim().split('\n');
}

it('starts Vite without extra arguments', async () => {
  expect(await viteArguments([])).toEqual(['exec', 'vite']);
});

it('passes --host on to Vite', async () => {
  expect(await viteArguments(['--host'])).toEqual(['exec', 'vite', '--host']);
});

it('passes --host with an address on to Vite', async () => {
  expect(await viteArguments(['--host', '0.0.0.0'])).toEqual(['exec', 'vite', '--host', '0.0.0.0']);
});

it('passes an unknown argument on unchanged', async () => {
  expect(await viteArguments(['--unknown', 'x'])).toEqual(['exec', 'vite', '--unknown', 'x']);
});

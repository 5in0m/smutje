// `pnpm cli <command>`: the server commands on the development data with the development key (ADR-004, ADR-007).
import { spawnSync } from 'node:child_process';
import { devDataKey } from './dev-key.ts';

const result = spawnSync(process.execPath, ['src/server/cli.ts', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, SMUTJE_DATA_KEY: process.env.SMUTJE_DATA_KEY ?? devDataKey() },
});
process.exit(result.status ?? 1);

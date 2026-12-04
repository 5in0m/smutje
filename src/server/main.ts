// Starts the Smutje server from environment variables and stops it cleanly on SIGTERM and SIGINT (ARCHITECTURE.md §10, ADR-003, ADR-007).
import type { AddressInfo } from 'node:net';
import { readConfig } from './config.ts';
import { StartError } from './data.ts';
import { startServer } from './start.ts';

const config = readConfig(process.env);
if (!config.ok) {
  for (const finding of config.findings) console.error(`${finding.path}: ${finding.code}`);
  if (config.findings.some((finding) => finding.code === 'missing-data-key')) {
    console.error(
      'Create a key with: node dist-server/cli.js generate-key – keep it in your password manager, apart from the backups.',
    );
  }
  process.exit(1);
}

startServer(config.value).then(
  (started) => {
    const { address, port } = started.server.address() as AddressInfo;
    console.log(`Smutje listening on http://${address}:${String(port)}`);
    const stop = (): void => {
      void started.close().then(() => process.exit(0));
    };
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
  },
  (error: unknown) => {
    console.error(error instanceof StartError ? error.message : error);
    process.exit(1);
  },
);

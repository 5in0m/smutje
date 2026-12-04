// Port of the browser tests, derived from the folder path so that parallel sessions never share one (ADR-001).
// Same formula as scripts/port.sh and harness.conf: 4200 + FNV-1a(UTF-8 bytes of the real path) % 800.
import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const firstPort = 4200;
const portCount = 800;

/** FNV-1a 32-bit over the UTF-8 bytes of a path, mapped into 4200..4999. */
export function portOfPath(path: string): number {
  let hash = 0x811c9dc5;
  for (const byte of Buffer.from(path)) {
    hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  }
  return firstPort + (hash % portCount);
}

/** Port of a folder (symlinks resolved like `pwd -P`). A numeric `override` (callers pass `APP_E2E_PORT`) wins. */
export function e2ePort(folder: string, override: string | undefined): number {
  if (override !== undefined && /^\d+$/.test(override)) return Number(override);
  return portOfPath(existsSync(folder) ? realpathSync(folder) : folder);
}

// `pnpm e2e:port` prints the port of the current folder; session scripts use it to show the port.
if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log(e2ePort(process.cwd(), process.env.APP_E2E_PORT));

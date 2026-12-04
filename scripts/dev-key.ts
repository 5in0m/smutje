// Development data key: read from data/dev-key.txt, created there if missing; only for `pnpm dev` and `pnpm cli` (ADR-007).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { generateDataKey } from '../src/storage/crypto/data-cipher.ts';

const FILE = 'data/dev-key.txt';

export function devDataKey(): string {
  if (existsSync(FILE)) return readFileSync(FILE, 'utf8').trim();
  mkdirSync('data', { recursive: true });
  const key = generateDataKey();
  writeFileSync(FILE, `${key}\n`, { mode: 0o600 });
  return key;
}

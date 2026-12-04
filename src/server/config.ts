// Reads the server configuration from environment variables only (ARCHITECTURE.md §10, ADR-004, ADR-006, ADR-007, ADR-027).
import type { Finding, Result } from '../domain/model/result.ts';
import { parseDataKey } from '../storage/crypto/data-cipher.ts';

// A plain e-mail address; no spaces, brackets or control characters, so it fits into the header.
const CONTACT_PATTERN = /^[^\s@()<>,;"]{1,64}@[^\s@()<>,;"]{1,190}\.[a-z]{2,24}$/i;

export const SETUP_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/;

export interface ServerConfig {
  port: number;
  host: string;
  dataDir: string;
  staticDir: string;
  publicUrl?: string;
  /** 32 bytes from SMUTJE_DATA_KEY; required (ADR-007). */
  dataKey: Uint8Array;
  setupCode?: string;
  /** Contact address for the user agent at Open Food Facts, from SMUTJE_OFF_CONTACT; optional (ADR-027). */
  offContact?: string;
}

type Env = Readonly<Record<string, string | undefined>>;

/** An empty string counts as not set. */
function read(env: Env, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value === '' ? undefined : value;
}

function readPort(value: string | undefined): number | undefined {
  if (value === undefined) return 8080;
  if (!/^\d+$/.test(value)) return undefined;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? port : undefined;
}

export function readConfig(env: Env): Result<ServerConfig> {
  const findings: Finding[] = [];
  const port = readPort(read(env, 'SMUTJE_PORT'));
  if (port === undefined) {
    findings.push({ level: 'error', path: 'SMUTJE_PORT', code: 'invalid-port' });
  }
  const publicUrl = read(env, 'SMUTJE_PUBLIC_URL');
  if (publicUrl !== undefined && !/^https?:\/\//.test(publicUrl)) {
    findings.push({ level: 'error', path: 'SMUTJE_PUBLIC_URL', code: 'invalid-url' });
  }
  const setupCode = read(env, 'SMUTJE_SETUP_CODE');
  if (setupCode !== undefined && !SETUP_CODE_PATTERN.test(setupCode)) {
    findings.push({ level: 'error', path: 'SMUTJE_SETUP_CODE', code: 'invalid-setup-code' });
  }
  const offContact = read(env, 'SMUTJE_OFF_CONTACT');
  if (offContact !== undefined && !CONTACT_PATTERN.test(offContact)) {
    findings.push({ level: 'error', path: 'SMUTJE_OFF_CONTACT', code: 'invalid-contact' });
  }
  const keyText = read(env, 'SMUTJE_DATA_KEY');
  const dataKey = keyText === undefined ? undefined : parseDataKey(keyText);
  if (keyText === undefined) {
    findings.push({ level: 'error', path: 'SMUTJE_DATA_KEY', code: 'missing-data-key' });
  } else if (dataKey === undefined) {
    findings.push({ level: 'error', path: 'SMUTJE_DATA_KEY', code: 'invalid-data-key' });
  }
  if (port === undefined || dataKey === undefined || findings.length > 0)
    return { ok: false, findings };

  const config: ServerConfig = {
    port,
    host: read(env, 'SMUTJE_HOST') ?? '127.0.0.1',
    dataDir: read(env, 'SMUTJE_DATA_DIR') ?? './data',
    staticDir: read(env, 'SMUTJE_STATIC_DIR') ?? './dist',
    dataKey,
  };
  if (publicUrl !== undefined) config.publicUrl = publicUrl;
  if (setupCode !== undefined) config.setupCode = setupCode;
  if (offContact !== undefined) config.offContact = offContact;
  return { ok: true, value: config, findings: [] };
}

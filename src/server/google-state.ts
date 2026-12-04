// Pending Google consents in the server's memory: random `state` and PKCE verifier per start, bound to the admin account, valid 10 minutes, usable once (T6, RFC 7636, ADR-040).
import { createHash, randomBytes } from 'node:crypto';

export const STATE_TTL_MS = 10 * 60_000;
/** More open consents than this are not needed; the oldest goes first. */
const MAX_OPEN = 20;

export interface GoogleStart {
  state: string;
  codeChallenge: string;
}

export interface GoogleStateStore {
  start(accountId: string): GoogleStart;
  /** The verifier and account of a fresh `state`; the state is used up either way. */
  take(state: string): { accountId: string; codeVerifier: string } | undefined;
}

export function createGoogleStateStore(
  opts: { nowMs?: () => number; random?: (n: number) => Buffer } = {},
): GoogleStateStore {
  const nowMs = opts.nowMs ?? Date.now;
  const random = opts.random ?? randomBytes;
  const open = new Map<string, { accountId: string; codeVerifier: string; at: number }>();
  return {
    start(accountId) {
      const state = random(32).toString('base64url');
      const codeVerifier = random(32).toString('base64url');
      open.set(state, { accountId, codeVerifier, at: nowMs() });
      while (open.size > MAX_OPEN) {
        const oldest = open.keys().next().value;
        if (oldest === undefined) break;
        open.delete(oldest);
      }
      const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
      return { state, codeChallenge };
    },
    take(state) {
      const found = open.get(state);
      open.delete(state);
      if (found === undefined || nowMs() - found.at > STATE_TTL_MS) return undefined;
      return { accountId: found.accountId, codeVerifier: found.codeVerifier };
    },
  };
}

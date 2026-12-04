// OAuth codes between consent and token, only in the memory of the server; a restart drops open codes on purpose (ADR-052).
import type { OAuthCode, OAuthCodeStore } from '../../app/oauth.ts';

/** Codes by the SHA-256 of the code; ended codes are forgotten whenever a new one comes in. */
export function createCodeStore(clock: () => number = Date.now): OAuthCodeStore {
  const codes = new Map<string, OAuthCode>();
  return {
    put(codeHash, code) {
      const now = clock();
      for (const [hash, stored] of codes) {
        if (Date.parse(stored.expiresAt) <= now) codes.delete(hash);
      }
      codes.set(codeHash, code);
    },
    take(codeHash) {
      const code = codes.get(codeHash);
      codes.delete(codeHash);
      return code;
    },
  };
}

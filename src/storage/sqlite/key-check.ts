// Stores and checks an encrypted test value so a wrong data key is noticed at start; rewritten when the key changes (ADR-007, ADR-033).
import type { DatabaseSync } from 'node:sqlite';
import type { DataCipher } from '../../domain/ports.ts';
import { DataKeyError } from '../crypto/data-cipher.ts';

const CONTEXT = 'meta/key-check';

/** The stored test value and the context it was encrypted with, if there is one. */
export function readKeyCheck(db: DatabaseSync): { value: string; context: string } | undefined {
  const value = db.prepare("SELECT value FROM meta WHERE key = 'key-check'").get()?.['value'];
  return typeof value === 'string' ? { value, context: CONTEXT } : undefined;
}

/** Writes (or replaces) the test value with `cipher`. */
export function writeKeyCheck(db: DatabaseSync, cipher: DataCipher): void {
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('key-check', ?)").run(
    cipher.encrypt('smutje', CONTEXT),
  );
}

export function checkDataKey(db: DatabaseSync, cipher: DataCipher): 'stored' | 'ok' | 'mismatch' {
  const stored = readKeyCheck(db);
  if (stored === undefined) {
    writeKeyCheck(db, cipher);
    return 'stored';
  }
  try {
    cipher.decrypt(stored.value, stored.context);
    return 'ok';
  } catch (error) {
    if (error instanceof DataKeyError) return 'mismatch';
    throw error;
  }
}

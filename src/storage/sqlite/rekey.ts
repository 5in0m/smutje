// Re-encrypts all personal documents, their change entries and the key check with a new data key, in one transaction (ADR-007, ADR-033).
import type { DatabaseSync } from 'node:sqlite';
import type { DataCipher, DocumentKind } from '../../domain/ports.ts';
import { ENCRYPTED_KINDS } from '../crypto/data-cipher.ts';
import { readKeyCheck, writeKeyCheck } from './key-check.ts';

const ENCRYPTED_PREFIX = 'enc1.';

function reseal(from: DataCipher, to: DataCipher, value: string, context: string): string {
  return to.encrypt(from.decrypt(value, context), context);
}

function assertEncrypted(value: unknown, kind: string, id: string): string {
  if (typeof value !== 'string' || !value.startsWith(ENCRYPTED_PREFIX))
    throw new Error(`not-encrypted ${kind}/${id}`);
  return value;
}

/** Re-encrypts everything from `from` to `to`; on any error nothing changes and the error is thrown on. */
export function rekeyDatabase(
  db: DatabaseSync,
  from: DataCipher,
  to: DataCipher,
): { documents: number; changes: number } {
  const kinds: readonly DocumentKind[] = ENCRYPTED_KINDS;
  const marks = kinds.map(() => '?').join(', ');
  const selectDocuments = db.prepare(
    `SELECT kind, id, data FROM documents WHERE kind IN (${marks})`,
  );
  const updateDocument = db.prepare('UPDATE documents SET data = ? WHERE kind = ? AND id = ?');
  const selectChanges = db.prepare(
    `SELECT seq, kind, id, before, after FROM changes WHERE kind IN (${marks}) ORDER BY seq`,
  );
  const updateChange = db.prepare('UPDATE changes SET before = ?, after = ? WHERE seq = ?');

  db.exec('BEGIN IMMEDIATE');
  try {
    const check = readKeyCheck(db);
    if (check !== undefined) from.decrypt(check.value, check.context);

    let documents = 0;
    for (const row of selectDocuments.all(...kinds)) {
      const kind = String(row['kind']);
      const id = String(row['id']);
      const data = assertEncrypted(row['data'], kind, id);
      updateDocument.run(reseal(from, to, data, `${kind}/${id}`), kind, id);
      documents += 1;
    }

    let changes = 0;
    for (const row of selectChanges.all(...kinds)) {
      const kind = String(row['kind']);
      const id = String(row['id']);
      const context = `change/${kind}/${id}`;
      const [before, after] = [row['before'], row['after']].map((value) =>
        value === null ? null : reseal(from, to, assertEncrypted(value, kind, id), context),
      );
      updateChange.run(before ?? null, after ?? null, Number(row['seq']));
      changes += 1;
    }

    writeKeyCheck(db, to);
    db.exec('COMMIT');
    return { documents, changes };
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

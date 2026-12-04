// The document store on SQLite: versions, conflict checks, change log, encryption of personal kinds (ARCHITECTURE.md §5–6, ADR-003, ADR-007).
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  Change,
  Conflict,
  DataCipher,
  DocumentKind,
  DocumentStore,
  StoredDocument,
  WriteMeta,
  WriteOp,
  WriteResult,
} from '../../domain/ports.ts';
import { ENCRYPTED_KINDS } from '../crypto/data-cipher.ts';

type Row = Record<string, unknown>;

const MAX_OPS = 5000;
const MAX_CHANGES_LIMIT = 1000;

function text(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') throw new Error(`Column ${key} is not text.`);
  return value;
}

function int(row: Row, key: string): number {
  const value = row[key];
  if (typeof value !== 'number') throw new Error(`Column ${key} is not a number.`);
  return value;
}

export function createDocumentStore(
  db: DatabaseSync,
  options: { cipher?: DataCipher; encryptedKinds?: readonly DocumentKind[] } = {},
): DocumentStore {
  const { cipher } = options;
  const encryptedKinds = options.encryptedKinds ?? ENCRYPTED_KINDS;

  function requireCipher(kind: DocumentKind): DataCipher | undefined {
    if (!encryptedKinds.includes(kind)) return undefined;
    if (cipher === undefined) throw new Error(`A data key is required for ${kind}.`);
    return cipher;
  }

  function sealData(kind: DocumentKind, id: string, data: unknown): string {
    const json = JSON.stringify(data);
    return requireCipher(kind)?.encrypt(json, `${kind}/${id}`) ?? json;
  }

  function sealChange(kind: DocumentKind, id: string, doc: StoredDocument | null): string | null {
    if (doc === null) return null;
    const json = JSON.stringify(doc);
    return requireCipher(kind)?.encrypt(json, `change/${kind}/${id}`) ?? json;
  }

  function openChange(kind: DocumentKind, id: string, value: unknown): StoredDocument | null {
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string') throw new Error('A change column is not text.');
    const json = requireCipher(kind)?.decrypt(value, `change/${kind}/${id}`) ?? value;
    return JSON.parse(json) as StoredDocument;
  }

  function toDocument(row: Row): StoredDocument {
    const kind = text(row, 'kind') as DocumentKind;
    const id = text(row, 'id');
    const raw = text(row, 'data');
    const json = requireCipher(kind)?.decrypt(raw, `${kind}/${id}`) ?? raw;
    return {
      kind,
      id,
      version: int(row, 'version'),
      data: JSON.parse(json),
      updatedAt: text(row, 'updated_at'),
      updatedBy: text(row, 'updated_by'),
    };
  }

  function toChange(row: Row): Change {
    const kind = text(row, 'kind') as DocumentKind;
    const id = text(row, 'id');
    return {
      seq: int(row, 'seq'),
      tx: int(row, 'tx'),
      at: text(row, 'at'),
      by: text(row, 'by'),
      command: text(row, 'command'),
      kind,
      id,
      before: openChange(kind, id, row['before']),
      after: openChange(kind, id, row['after']),
    };
  }

  const selectOne = db.prepare('SELECT * FROM documents WHERE kind = ? AND id = ?');
  const selectKind = db.prepare('SELECT * FROM documents WHERE kind = ? ORDER BY id');
  const upsert = db.prepare(
    `INSERT INTO documents (kind, id, version, data, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (kind, id) DO UPDATE SET version = excluded.version, data = excluded.data,
       updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
  );
  const remove = db.prepare('DELETE FROM documents WHERE kind = ? AND id = ?');
  const maxVersion = db.prepare('SELECT MAX(version) AS v FROM changes WHERE kind = ? AND id = ?');
  const insertChange = db.prepare(
    `INSERT INTO changes (tx, at, by, command, kind, id, version, before, after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const setTx = db.prepare('UPDATE changes SET tx = ? WHERE seq = ?');
  const byTx = db.prepare('SELECT * FROM changes WHERE tx = ? ORDER BY seq');
  const since = db.prepare('SELECT * FROM changes WHERE seq > ? ORDER BY seq LIMIT ?');
  const last = db.prepare('SELECT MAX(seq) AS s FROM changes');

  function current(kind: DocumentKind, id: string): StoredDocument | undefined {
    const row = selectOne.get(kind, id);
    return row === undefined ? undefined : toDocument(row);
  }

  function validate(ops: readonly WriteOp[]): void {
    if (ops.length < 1 || ops.length > MAX_OPS)
      throw new RangeError(`write takes 1 to ${String(MAX_OPS)} operations`);
    const seen = new Set<string>();
    for (const op of ops) {
      const key = `${op.kind}\u0000${op.id}`;
      if (seen.has(key)) throw new RangeError('write takes at most one operation per document');
      seen.add(key);
      requireCipher(op.kind);
    }
  }

  function apply(
    meta: WriteMeta,
    ops: readonly WriteOp[],
    existing: (StoredDocument | undefined)[],
  ): WriteResult {
    const documents: (StoredDocument | null)[] = [];
    let tx = 0;
    ops.forEach((op, index) => {
      const before = existing[index] ?? null;
      let after: StoredDocument | null = null;
      let version: number;
      if (op.type === 'put') {
        if (before === null) {
          const row = maxVersion.get(op.kind, op.id);
          const highest = row?.['v'];
          version = (typeof highest === 'number' ? highest : 0) + 1;
        } else {
          version = before.version + 1;
        }
        after = {
          kind: op.kind,
          id: op.id,
          version,
          data: op.data,
          updatedAt: meta.at,
          updatedBy: meta.by,
        };
        upsert.run(op.kind, op.id, version, sealData(op.kind, op.id, op.data), meta.at, meta.by);
      } else {
        version = op.expectedVersion + 1;
        remove.run(op.kind, op.id);
      }
      const values: SQLInputValue[] = [
        tx,
        meta.at,
        meta.by,
        meta.command,
        op.kind,
        op.id,
        version,
        sealChange(op.kind, op.id, before),
        sealChange(op.kind, op.id, after),
      ];
      const { lastInsertRowid } = insertChange.run(...values);
      if (index === 0) {
        tx = Number(lastInsertRowid);
        setTx.run(tx, tx);
      }
      documents.push(after);
    });
    return { ok: true, tx, documents };
  }

  return {
    get: (kind, id) => {
      requireCipher(kind);
      return current(kind, id);
    },
    list: (kind) => {
      requireCipher(kind);
      return selectKind.all(kind).map(toDocument);
    },
    write(meta, ops) {
      validate(ops);
      db.exec('BEGIN IMMEDIATE');
      try {
        const existing = ops.map((op) => current(op.kind, op.id));
        const conflicts: Conflict[] = [];
        ops.forEach((op, index) => {
          const actual = existing[index]?.version ?? null;
          const expected = op.expectedVersion;
          if (actual !== expected) {
            conflicts.push({
              kind: op.kind,
              id: op.id,
              expectedVersion: expected,
              actualVersion: actual,
            });
          }
        });
        if (conflicts.length > 0) {
          db.exec('ROLLBACK');
          return { ok: false, conflicts };
        }
        const result = apply(meta, ops, existing);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw error;
      }
    },
    changesOfTx: (tx) => byTx.all(tx).map(toChange),
    changesSince(seq, limit) {
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CHANGES_LIMIT) {
        throw new RangeError(`limit must be a whole number from 1 to ${String(MAX_CHANGES_LIMIT)}`);
      }
      return since.all(seq, limit).map(toChange);
    },
    lastSeq() {
      const value = last.get()?.['s'];
      return typeof value === 'number' ? value : 0;
    },
  };
}

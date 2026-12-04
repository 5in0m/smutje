// The change list for syncing devices: what changed since a sequence number, without contents (ARCHITECTURE.md §5, ADR-007).
import type { DocumentKind, DocumentStore } from '../domain/ports.ts';

export const MAX_CHANGES = 500;

export interface ChangeEntry {
  seq: number;
  tx: number;
  kind: DocumentKind;
  id: string;
  command: string;
  at: string;
  by: string;
}

/**
 * At most `MAX_CHANGES` entries. `lastSeq` is the number up to which the list is complete: the
 * last entry if the list is full, otherwise the newest number of the store.
 */
export function changesSince(
  store: DocumentStore,
  seq: number,
): { lastSeq: number; changes: ChangeEntry[] } {
  const changes = store
    .changesSince(seq, MAX_CHANGES)
    .map(({ seq: s, tx, kind, id, command, at, by }) => ({
      seq: s,
      tx,
      kind,
      id,
      command,
      at,
      by,
    }));
  const lastSeq = changes.length === MAX_CHANGES ? (changes.at(-1)?.seq ?? seq) : store.lastSeq();
  return { lastSeq, changes };
}

// Outcome of a command: the value, or why nothing was written (ARCHITECTURE.md §5, ADR-003).
import type { Finding } from '../domain/model/result.ts';
import type { WriteResult } from '../domain/ports.ts';

export type CommandResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: 'invalid'; findings: Finding[] }
  | { ok: false; reason: 'conflict'; actualVersion: number | null }
  | { ok: false; reason: 'not-found' };

/** The conflict of a failed write; the first document that differs names the version. */
export function conflictOf(result: Extract<WriteResult, { ok: false }>): CommandResult<never> {
  return {
    ok: false,
    reason: 'conflict',
    actualVersion: result.conflicts[0]?.actualVersion ?? null,
  };
}

// Deletes stored plan proposals older than 14 days in the daily run, without a command, like the change log (P9, ADR-019).
import type { DatabaseSync } from 'node:sqlite';
import { PROPOSAL_KEEP_DAYS } from '../domain/model/plan-proposal.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A proposal is never changed, so its `updated_at` is when it was made; returns how many went. */
export function pruneProposals(db: DatabaseSync, nowMs: number): number {
  const before = new Date(nowMs - PROPOSAL_KEEP_DAYS * DAY_MS).toISOString();
  const { changes } = db
    .prepare("DELETE FROM documents WHERE kind = 'plan-proposal' AND updated_at < ?")
    .run(before);
  return Number(changes);
}

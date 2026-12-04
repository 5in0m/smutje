// Calls and cost of the AI per calendar month on SQLite; a count, no document and no command (ADR-029).
import type { DatabaseSync } from 'node:sqlite';
import type { AiUsageStore } from '../../domain/ports.ts';

export function createAiUsageStore(db: DatabaseSync): AiUsageStore {
  const upsert = db.prepare(
    `INSERT INTO ai_usage (month, calls, cost_micro_usd) VALUES (?, 1, ?)
     ON CONFLICT(month) DO UPDATE SET calls = calls + 1, cost_micro_usd = cost_micro_usd + excluded.cost_micro_usd`,
  );
  const byMonth = db.prepare('SELECT calls, cost_micro_usd FROM ai_usage WHERE month = ?');
  return {
    add(month, costMicroUsd) {
      upsert.run(month, costMicroUsd);
    },
    get(month) {
      const row = byMonth.get(month);
      return {
        calls: Number(row?.['calls'] ?? 0),
        costMicroUsd: Number(row?.['cost_micro_usd'] ?? 0),
      };
    },
  };
}

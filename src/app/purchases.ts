// Use case of the evaluation: the purchases of a time range, newest first, with a limit; reads only (ADR-012, ADR-035).
import { MAX_STATS_PURCHASES, type PurchasesResponse } from '../domain/contract/stats.ts';
import { purchaseSchema, type Purchase } from '../domain/model/schema.ts';
import type { Range } from '../domain/model/stats.ts';
import type { DocumentStore } from '../domain/ports.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Valid purchases with `from ≤ date ≤ to`, newest first (then id); more than `limit` → `truncated`. */
export function listPurchases(
  store: DocumentStore,
  range: Range,
  limit = MAX_STATS_PURCHASES,
): PurchasesResponse {
  const purchases: Purchase[] = [];
  for (const doc of store.list('purchase')) {
    const parsed = purchaseSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    const { date } = parsed.data;
    if (date >= range.from && date <= range.to) purchases.push(parsed.data);
  }
  purchases.sort((a, b) => compareText(b.date, a.date) || compareText(a.id, b.id));
  return { purchases: purchases.slice(0, limit), truncated: purchases.length > limit };
}

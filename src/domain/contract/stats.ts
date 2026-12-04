// Answer format of the evaluation: the purchases of a time range, newest first, at most 50 000 (ADR-012, ADR-035).
import { z } from 'zod';
import { purchaseSchema } from '../model/schema.ts';

export const MAX_STATS_PURCHASES = 50000;

/** `truncated`: there were more purchases in the range than were sent. */
export const purchasesResponse = z.strictObject({
  purchases: z.array(purchaseSchema).max(MAX_STATS_PURCHASES),
  truncated: z.boolean(),
});

export type PurchasesResponse = z.infer<typeof purchasesResponse>;

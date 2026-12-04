// Request and answer formats of „Verbraucht“ and „Weggeworfen“ at a pantry item (V9, ADR-011).
import { z } from 'zod';
import { unitSchema } from '../model/schema.ts';

/** `all`, whole packs (K4), a quarter, a half or three quarters left, or an amount left in any unit of its family. */
export const consumeChoiceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('all') }),
  z.strictObject({ kind: z.literal('packs'), n: z.int().min(1).max(1000) }),
  z.strictObject({
    kind: z.literal('fraction'),
    left: z.union([z.literal(0.25), z.literal(0.5), z.literal(0.75)]),
  }),
  z.strictObject({
    kind: z.literal('left'),
    amount: z.number().positive().max(100_000),
    unit: unitSchema,
  }),
]);

export const consumeRequest = z.strictObject({
  version: z.int().min(1),
  choice: consumeChoiceSchema,
  waste: z.boolean(),
});

/** `deleted`: nothing of the item is left; otherwise `version` is that of the item as it stays. */
export const consumeResponse = z.strictObject({
  deleted: z.boolean(),
  version: z.int().min(1).optional(),
  tx: z.int().min(1),
});

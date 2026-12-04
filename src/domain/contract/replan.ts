// Request and answer formats of „Umplanen“ for one plan entry, shared by server and interface (P9, ADR-019).
import { z } from 'zod';
import { planProposalSchema } from '../model/plan-proposal.ts';
import { idSchema, planEntrySchema } from '../model/schema.ts';

const version = z.int().min(1);

/** `null` replaces nothing: the entry only moves or drops. */
export const replanRequest = z.strictObject({
  replacement: z.union([
    z.strictObject({ recipeId: idSchema }),
    z.strictObject({ text: z.string().trim().min(1).max(200) }),
    z.null(),
  ]),
  seed: z.int().min(0).max(0xffffffff).optional(),
});

/** Each variant is applied with `POST /api/plan/proposals/apply`; `before` and `titles` as in the preview of a stored proposal. */
export const replanResponse = z.strictObject({
  variants: z
    .array(
      z.strictObject({
        kind: z.enum(['move', 'chain', 'drop']),
        proposal: planProposalSchema,
        entryVersions: z.record(idSchema, version),
        cost: z.int().min(0),
      }),
    )
    .max(3),
  before: z.record(idSchema, planEntrySchema),
  titles: z.record(idSchema, z.string().max(200)),
});

export type ReplanRequest = z.infer<typeof replanRequest>;
export type ReplanResponse = z.infer<typeof replanResponse>;

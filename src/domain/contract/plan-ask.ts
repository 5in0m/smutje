// Request and answer of „Frag Smutje“: a wish or question for chosen places; the answer is a stored AI proposal, a comment, or why the AI did not answer (M6, ADR-039).
import { z } from 'zod';
import { WISH_MAX } from '../ai/plan-input.ts';
import { planProposalSchema } from '../model/plan-proposal.ts';
import { idSchema, localDateSchema, slugSchema } from '../model/schema.ts';
import { AI_FAILURES } from './ai.ts';

/** The AI answers at most 14 entries, so at most 14 places. */
export const MAX_ASK_SLOTS = 14;

export const planAskRequest = z.strictObject({
  wish: z.string().trim().min(1).max(WISH_MAX),
  slots: z.array(z.strictObject({ date: localDateSchema, mealId: slugSchema })).max(MAX_ASK_SLOTS),
  personIds: z.array(idSchema).max(20).optional(),
});

/** `id` and `proposal` are `null` when the AI only answered a question or nothing fitted. */
export const planAskResponse = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    id: idSchema.nullable(),
    version: z.int().min(1).nullable(),
    proposal: planProposalSchema.nullable(),
    comment: z.string().max(2000).nullable(),
    dropped: z.int().min(0),
  }),
  z.strictObject({ ok: z.literal(false), reason: z.enum(AI_FAILURES) }),
]);

export type PlanAskRequest = z.infer<typeof planAskRequest>;
export type PlanAskResponse = z.infer<typeof planAskResponse>;

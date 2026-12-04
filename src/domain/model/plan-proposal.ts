// Format `smutje.plan-proposal` version 1: changes to the plan that Smutje, the AI or someone outside proposes, and the stored proposal (P9, ADR-019).
import { z } from 'zod';
import { REASON_CODES } from '../planner/types.ts';
import { idSchema, localDateSchema, slugSchema, timeSchema, timestampSchema } from './schema.ts';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const servings = z.number().int().min(1).max(100);

export const PROPOSAL_FORMAT = 'smutje.plan-proposal';
/** Days a stored proposal waits before it is no longer listed and the server deletes it. */
export const PROPOSAL_KEEP_DAYS = 14;

const reasonSchema = z.strictObject({
  code: z.enum(REASON_CODES),
  points: z.int().min(-1000).max(1000),
  params: z.record(z.string().max(40), z.union([z.string().max(200), z.number()])),
});
const reasons = z.array(reasonSchema).max(10).optional();
const reason = text(1, 500).optional();

const addChange = z
  .strictObject({
    op: z.literal('add'),
    date: localDateSchema,
    mealId: slugSchema,
    recipeId: idSchema.optional(),
    text: text(1, 200).optional(),
    leftoverId: idSchema.optional(),
    persons: servings.optional(),
    personIds: z.array(idSchema).max(20).optional(),
    time: timeSchema.optional(),
    reasons,
    reason,
  })
  .refine((c) => c.recipeId !== undefined || c.text !== undefined, { error: 'recipe-or-text' });
const moveChange = z.strictObject({
  op: z.literal('move'),
  entryId: idSchema,
  date: localDateSchema,
  mealId: slugSchema,
  reasons,
  reason,
});
const removeChange = z.strictObject({
  op: z.literal('remove'),
  entryId: idSchema,
  reasons,
  reason,
});

export const planChangeSchema = z.union([addChange, moveChange, removeChange]);
export const planProposalSchema = z.strictObject({
  format: z.literal(PROPOSAL_FORMAT),
  version: z.literal(1),
  source: z.enum(['planner', 'ai', 'external']),
  comment: text(1, 2000).optional(),
  changes: z.array(planChangeSchema).min(1).max(100),
});
/** Where a proposal from outside came from (ADR-037): over MCP with a key, or pasted from a chat (Z4). */
export const proposalFromSchema = z.strictObject({
  channel: z.enum(['mcp', 'paste']),
  keyName: z.string().min(1).max(60).optional(),
});
export const planProposalDocSchema = z.strictObject({
  id: idSchema,
  createdAt: timestampSchema,
  proposal: planProposalSchema,
  entryVersions: z.record(idSchema, z.int().min(1)), // versions of the entries that move/remove name
  from: proposalFromSchema.optional(),
});

export type PlanChange = z.infer<typeof planChangeSchema>;
export type PlanProposal = z.infer<typeof planProposalSchema>;
export type PlanProposalDoc = z.infer<typeof planProposalDocSchema>;
export type ProposalFrom = z.infer<typeof proposalFromSchema>;

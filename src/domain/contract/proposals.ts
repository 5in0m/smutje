// Request and answer formats of plan proposals: plan places, list, preview, apply, discard; shared by server and interface (P9, ADR-019).
import { z } from 'zod';
import {
  planChangeSchema,
  planProposalSchema,
  proposalFromSchema,
} from '../model/plan-proposal.ts';
import {
  idSchema,
  localDateSchema,
  planEntrySchema,
  slugSchema,
  timestampSchema,
} from '../model/schema.ts';

export const MAX_SLOTS = 42;
const version = z.int().min(1);
const placeSchema = z.strictObject({ date: localDateSchema, mealId: slugSchema });
const accept = z.array(z.int().min(0).max(99)).max(100);
const entryVersions = z.record(idSchema, version);

/** An empty `slots` is a finding (`no-slots`), not a bad request. */
export const createProposalRequest = z.strictObject({
  slots: z.array(placeSchema).max(MAX_SLOTS),
  personIds: z.array(idSchema).max(20).optional(),
  seed: z.int().min(0).max(0xffffffff).optional(),
});
/** A place that is taken or found nothing; `proposal` is `null` when no place found anything. */
export const createProposalResponse = z.strictObject({
  id: idSchema.nullable(),
  version: version.nullable(),
  proposal: planProposalSchema.nullable(),
  dropped: z.array(placeSchema.extend({ code: z.enum(['no-match', 'slot-taken']) })).max(MAX_SLOTS),
});

export const proposalSummarySchema = z.strictObject({
  id: idSchema,
  version,
  createdAt: timestampSchema,
  source: planProposalSchema.shape.source,
  changes: z.int().min(1),
});
export const listProposalsResponse = z.strictObject({
  proposals: z.array(proposalSummarySchema).max(100),
});

export const dropCodeSchema = z.enum([
  'past',
  'unknown-meal',
  'unknown-recipe',
  'unknown-leftover',
  'unknown-person',
  'unknown-entry',
  'fixed-entry',
]);
/** Every change with its index in the proposal; `before` holds today's state of the entries that move/remove name, `titles` the recipes named. */
export const previewProposalResponse = z.strictObject({
  id: idSchema,
  version,
  proposal: planProposalSchema,
  changes: z.array(z.strictObject({ index: z.int().min(0), change: planChangeSchema })).max(100),
  dropped: z.array(z.strictObject({ index: z.int().min(0), code: dropCodeSchema })).max(100),
  before: z.record(idSchema, planEntrySchema),
  titles: z.record(idSchema, z.string().max(200)),
  /** Only on a proposal from outside (ADR-037). */
  from: proposalFromSchema.optional(),
});

export const applyStoredRequest = z.strictObject({ accept });
/** `allowEntryIds` (M5): the entries the user replans or swaps; they may be named even when planned by hand. */
export const applyDirectRequest = z.strictObject({
  proposal: planProposalSchema,
  entryVersions,
  accept,
  allowEntryIds: z.array(idSchema).max(2).optional(),
});
export const applyProposalResponse = z.strictObject({
  applied: z.int().min(0),
  shoppingAffected: z.boolean(),
  tx: z.int().min(1).nullable(),
});
/** Discarding takes the version from the query (`?version=`), like every DELETE. */
export const discardProposalResponse = z.strictObject({ tx: z.int().min(1) });

export type CreateProposalResponse = z.infer<typeof createProposalResponse>;
export type ProposalSummary = z.infer<typeof proposalSummarySchema>;
export type PreviewProposalResponse = z.infer<typeof previewProposalResponse>;
export type ApplyProposalResponse = z.infer<typeof applyProposalResponse>;

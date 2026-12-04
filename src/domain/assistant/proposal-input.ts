// Input of the tool `propose_plan`: a plan proposal without `source`, which the server sets to `external` (ADR-037).
import { z } from 'zod';
import { planProposalSchema } from '../model/plan-proposal.ts';

export const externalProposalSchema = planProposalSchema.omit({ source: true });
export const proposePlanInput = z.strictObject({ proposal: externalProposalSchema });
/** Open proposals from outside at most; one more is `too-many-proposals`. */
export const MAX_OPEN_EXTERNAL = 20;

export type ExternalProposal = z.infer<typeof externalProposalSchema>;

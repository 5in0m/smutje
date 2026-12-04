// A plan proposal from outside (MCP, later pasted from a chat): checked against schema, plan and versions on the server, only what fits is stored, nothing is applied (ADR-037, ADR-019).
import {
  MAX_OPEN_EXTERNAL,
  externalProposalSchema,
} from '../../domain/assistant/proposal-input.ts';
import type { PlanProposal, ProposalFrom } from '../../domain/model/plan-proposal.ts';
import { checkProposal, type DropCode } from '../../domain/planner/check.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { CommandContext } from '../context.ts';
import { checkContext, listProposals, saveProposal } from '../proposals.ts';
import { getSettings } from '../settings.ts';
import { fillMessage, invalidInputMessage, MAX_ERROR_PATHS, MESSAGES } from './messages.ts';

export type Dropped = { index: number; code: DropCode }[];

export type SubmitResult =
  | { ok: true; id: string; accepted: number; dropped: Dropped }
  | { ok: false; code: 'invalid'; paths: string[] }
  | { ok: false; code: 'too-many-proposals' }
  | { ok: false; code: 'nothing-left'; dropped: Dropped }
  | { ok: false; code: 'conflict' };

export function submitExternalProposal(
  store: DocumentStore,
  ctx: CommandContext,
  input: { proposal: unknown; from: ProposalFrom },
  today: string,
): SubmitResult {
  const parsed = externalProposalSchema.safeParse(input.proposal);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((issue) => issue.path.join('.'));
    return { ok: false, code: 'invalid', paths: paths.slice(0, MAX_ERROR_PATHS) };
  }
  const open = listProposals(store, ctx.now).filter((p) => p.source === 'external').length;
  if (open >= MAX_OPEN_EXTERNAL) return { ok: false, code: 'too-many-proposals' };

  const proposal: PlanProposal = { ...parsed.data, source: 'external' };
  const checkCtx = checkContext(store, today);
  const checked = checkProposal(proposal, checkCtx);
  if (checked.changes.length === 0) {
    return { ok: false, code: 'nothing-left', dropped: checked.dropped };
  }
  // The versions of today, so that applying sees whether the plan changed in between.
  const entryVersions: Record<string, number> = {};
  for (const change of checked.changes) {
    if (change.op === 'add') continue;
    const version = store.get('plan-entry', change.entryId)?.version;
    if (version !== undefined) entryVersions[change.entryId] = version;
  }
  const saved = saveProposal(
    store,
    ctx,
    { ...proposal, changes: checked.changes },
    entryVersions,
    input.from,
  );
  if (!saved.ok) return { ok: false, code: 'conflict' };
  return {
    ok: true,
    id: saved.value.id,
    accepted: checked.changes.length,
    dropped: checked.dropped,
  };
}

/** What `propose_plan` answers the external AI, or the sentence of its tool error. */
export type ProposePlanAnswer =
  | { proposalId: string; accepted: number; dropped: Dropped; message: string }
  | { toolError: string };

/** The tool `propose_plan`: the proposal from a key of the household, stored for the household to confirm. */
export function proposePlanForAssistant(
  store: DocumentStore,
  ctx: CommandContext,
  input: { proposal: unknown; keyName: string },
  today: string,
): ProposePlanAnswer {
  const from: ProposalFrom = { channel: 'mcp', keyName: input.keyName.slice(0, 60) };
  const result = submitExternalProposal(store, ctx, { proposal: input.proposal, from }, today);
  if (result.ok) {
    const { id, accepted, dropped } = result;
    const message = fillMessage(MESSAGES.proposal.saved, { accepted, dropped: dropped.length });
    return { proposalId: id, accepted, dropped, message };
  }
  switch (result.code) {
    case 'invalid':
      return {
        toolError: invalidInputMessage(
          result.paths.map((p) => (p === '' ? 'proposal' : `proposal.${p}`)),
        ),
      };
    case 'nothing-left': {
      const codes = [...new Set(result.dropped.map((d) => d.code))].join(', ');
      return { toolError: fillMessage(MESSAGES.errors['nothing-left'], { codes }) };
    }
    case 'too-many-proposals':
      return { toolError: MESSAGES.errors['too-many-proposals'] };
    case 'conflict':
      // A new id with `expectedVersion: null` only collides when ids repeat: a fault of the server.
      throw new Error('proposal-conflict');
  }
}

/** The description of `propose_plan` with the meals of this household (id and name). */
export function proposePlanDescription(store: DocumentStore): string {
  const meals = getSettings(store)
    .meals.map((meal) => `${meal.id} (${meal.name})`)
    .join(', ');
  return fillMessage(MESSAGES.tools['propose_plan'] ?? '', { meals });
}

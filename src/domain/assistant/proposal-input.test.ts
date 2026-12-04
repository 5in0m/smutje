// Tests the input of `propose_plan`: strict, without `source`, with at least one change (ADR-037).
import { describe, expect, it } from 'vitest';
import { externalProposalSchema, proposePlanInput } from './proposal-input.ts';

const add = { op: 'add', date: '2026-11-23', mealId: 'abend', text: 'Pfannkuchen' };
const base = { format: 'smutje.plan-proposal', version: 1, changes: [add] };

describe('external proposal input', () => {
  it('takes a proposal without source', () => {
    expect(proposePlanInput.safeParse({ proposal: base }).success).toBe(true);
  });

  it('rejects a proposal that names its source', () => {
    expect(externalProposalSchema.safeParse({ ...base, source: 'external' }).success).toBe(false);
  });

  it('rejects a proposal without changes', () => {
    expect(externalProposalSchema.safeParse({ format: base.format, version: 1 }).success).toBe(
      false,
    );
    expect(externalProposalSchema.safeParse({ ...base, changes: [] }).success).toBe(false);
  });

  it('rejects other fields next to the proposal', () => {
    expect(proposePlanInput.safeParse({ proposal: base, apply: true }).success).toBe(false);
  });
});

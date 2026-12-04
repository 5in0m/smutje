// Tests the check of a plan proposal: one case per drop code, and which source may name entries planned by hand (P9, ADR-019).
import { describe, expect, it } from 'vitest';
import type { PlanChange, PlanProposal } from '../model/plan-proposal.ts';
import type { PlanEntry } from '../model/schema.ts';
import { checkProposal, type CheckContext } from './check.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = '2026-11-21';
const entry = (n: number, extra: Partial<PlanEntry> = {}): PlanEntry => ({
  id: id(n),
  date: '2026-11-23',
  mealId: 'abend',
  text: 'Brot',
  persons: 2,
  cooked: false,
  origin: 'auto',
  ...extra,
});
const ENTRIES = [
  entry(10),
  entry(11, { cooked: true }),
  entry(12, { date: '2026-11-20' }),
  entry(13, { origin: 'manual' }),
  entry(14, { origin: undefined }),
  entry(15, { prepared: { takes: [] } }),
];
const CTX: CheckContext = {
  recipes: new Set([id(1)]),
  meals: new Set(['mittag', 'abend']),
  entries: new Map(ENTRIES.map((e) => [e.id, e])),
  leftovers: new Set([id(50)]),
  people: new Set([id(101)]),
  today: TODAY,
};
const proposal = (
  changes: PlanChange[],
  source: PlanProposal['source'] = 'planner',
): PlanProposal => ({ format: 'smutje.plan-proposal', version: 1, source, changes });
const add = (extra: Partial<Extract<PlanChange, { op: 'add' }>> = {}): PlanChange => ({
  op: 'add',
  date: '2026-11-23',
  mealId: 'abend',
  recipeId: id(1),
  ...extra,
});
const codes = (p: PlanProposal, ctx: CheckContext = CTX): string[] =>
  checkProposal(p, ctx).dropped.map((d) => d.code);

describe('checkProposal', () => {
  it('keeps valid changes with their index', () => {
    const result = checkProposal(
      proposal([
        add({ date: '2026-11-19' }),
        add(),
        { op: 'move', entryId: id(10), date: '2026-11-24', mealId: 'mittag' },
        { op: 'remove', entryId: id(10) },
      ]),
      CTX,
    );
    expect(result.kept).toEqual([1, 2, 3]);
    expect(result.changes).toHaveLength(3);
    expect(result.dropped).toEqual([{ index: 0, code: 'past' }]);
  });

  it('names one code per reason', () => {
    expect(codes(proposal([add({ date: '2026-11-20' })]))).toEqual(['past']);
    expect(codes(proposal([add({ mealId: 'nachts' })]))).toEqual(['unknown-meal']);
    expect(codes(proposal([add({ recipeId: id(2) })]))).toEqual(['unknown-recipe']);
    expect(
      codes(proposal([add({ recipeId: undefined, text: 'Rest', leftoverId: id(51) })])),
    ).toEqual(['unknown-leftover']);
    expect(codes(proposal([add({ personIds: [id(102)] })]))).toEqual(['unknown-person']);
    expect(codes(proposal([{ op: 'remove', entryId: id(99) }]))).toEqual(['unknown-entry']);
    expect(
      codes(proposal([{ op: 'move', entryId: id(99), date: '2026-11-24', mealId: 'abend' }])),
    ).toEqual(['unknown-entry']);
    expect(codes(proposal([{ op: 'remove', entryId: id(11) }]))).toEqual(['fixed-entry']);
    expect(codes(proposal([{ op: 'remove', entryId: id(12) }]))).toEqual(['fixed-entry']);
    expect(
      codes(proposal([{ op: 'move', entryId: id(11), date: '2026-11-24', mealId: 'abend' }])),
    ).toEqual(['fixed-entry']);
  });

  it('lets only a proposal from outside name an entry planned by hand', () => {
    const removeManual = (source: PlanProposal['source']): PlanProposal =>
      proposal([{ op: 'remove', entryId: id(13) }], source);
    expect(codes(removeManual('planner'))).toEqual(['fixed-entry']);
    expect(codes(removeManual('ai'))).toEqual(['fixed-entry']);
    expect(codes(removeManual('external'))).toEqual([]);
    // Without `origin` an entry counts as planned by hand.
    expect(codes(proposal([{ op: 'remove', entryId: id(14) }]))).toEqual(['fixed-entry']);
  });

  it('keeps a prepared entry fixed (J4)', () => {
    expect(codes(proposal([{ op: 'remove', entryId: id(15) }]))).toEqual(['fixed-entry']);
  });

  it('allows the entry the user replans at', () => {
    expect(
      codes(proposal([{ op: 'remove', entryId: id(13) }]), { ...CTX, allowEntryId: id(13) }),
    ).toEqual([]);
    // A cooked entry stays fixed even then.
    expect(
      codes(proposal([{ op: 'remove', entryId: id(11) }]), { ...CTX, allowEntryId: id(11) }),
    ).toEqual(['fixed-entry']);
  });
});

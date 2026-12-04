// Tests the helpers of „Umplanen“: cost in words, reasons, entries to swap with, the proposal of a swap (P9, ADR-019).
import { describe, expect, it } from 'vitest';
import type { PlanEntryEntry } from '../domain/contract/plan.ts';
import type { ReplanResponse } from '../domain/contract/replan.ts';
import {
  costText,
  swapCandidates,
  swapProposal,
  variantName,
  variantReasons,
} from './replan-view.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (n: number, date: string, cooked = false): PlanEntryEntry => ({
  entry: { id: id(n), date, mealId: 'abend', text: `Essen ${String(n)}`, persons: 2, cooked },
  version: n,
});
type Variant = ReplanResponse['variants'][number];
const variant = (kind: Variant['kind'], changes: Variant['proposal']['changes']): Variant => ({
  kind,
  cost: 0,
  entryVersions: {},
  proposal: { format: 'smutje.plan-proposal', version: 1, source: 'planner', changes },
});

describe('replan view', () => {
  it('counts only the changes beside the entry and its replacement', () => {
    const move = variant('move', [
      { op: 'add', date: '2026-11-23', mealId: 'abend', text: 'Pizza' },
      { op: 'move', entryId: id(1), date: '2026-11-26', mealId: 'abend' },
    ]);
    expect(variantName(move)).toBe('Verschieben');
    expect(costText(move, id(1))).toBe('nichts sonst ändert sich');
    const chain = variant('chain', [
      { op: 'move', entryId: id(1), date: '2026-11-24', mealId: 'abend' },
      {
        op: 'move',
        entryId: id(2),
        date: '2026-11-26',
        mealId: 'abend',
        reasons: [{ code: 'moved', points: -1, params: { title: 'Suppe', day: '2026-11-26' } }],
      },
    ]);
    expect(variantName(chain)).toBe('Nachrücken');
    expect(costText(chain, id(1))).toBe('1 weitere Änderungen');
    expect(variantReasons(chain).map((r) => r.code)).toEqual(['moved']);
  });

  it('offers entries within two weeks that are not cooked and not past', () => {
    const target = at(1, '2026-11-23');
    const entries = [
      at(9, '2026-11-20'),
      target,
      at(2, '2026-11-24'),
      at(3, '2026-11-25', true),
      at(4, '2026-12-06'),
      at(5, '2026-12-07'),
    ];
    expect(swapCandidates(entries, target, '2026-11-21').map((e) => e.version)).toEqual([2, 4]);
  });

  it('swaps two places with the versions of both entries', () => {
    const { proposal, entryVersions } = swapProposal(at(1, '2026-11-23'), at(2, '2026-11-24'));
    expect(proposal.changes).toEqual([
      { op: 'move', entryId: id(1), date: '2026-11-24', mealId: 'abend' },
      { op: 'move', entryId: id(2), date: '2026-11-23', mealId: 'abend' },
    ]);
    expect(entryVersions).toEqual({ [id(1)]: 1, [id(2)]: 2 });
  });
});

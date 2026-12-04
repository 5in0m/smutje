// Tests the AI task of „Frag Smutje“ with the invented answers in the repository: unknown recipes and places drop out, a question gives only a comment, no person or amount in the parts (M6, ADR-039).
import { describe, expect, it } from 'vitest';
import { planProposalSchema } from '../model/plan-proposal.ts';
import type { PantryItem, Recipe } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import { planWishInput } from './plan-input.ts';
import {
  aiPlanSchema,
  PLAN_SYSTEM,
  planFromWishTask,
  toPlanProposal,
  type AiPlan,
} from './plan-tasks.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// The same answers as plan-wish-ok.json and plan-wish-comment.json, which app/plan-ai.test.ts reads (domain reads no files).
const ANSWERS: Record<string, AiPlan> = {
  'plan-wish-ok.json': {
    entries: [
      {
        date: '2026-11-25',
        mealId: 'abend',
        recipeId: id(1),
        text: null,
        reason: 'Der Kürbis läuft bald ab.',
      },
      {
        date: '2026-11-26',
        mealId: 'abend',
        recipeId: id(9999),
        text: null,
        reason: 'Ein Rezept, das es nicht gibt.',
      },
    ],
    comment: 'Heute ohne Pasta.',
  },
  'plan-wish-comment.json': {
    entries: [],
    comment: 'Aus dem restlichen Kürbis wird eine Suppe.',
  },
};
const fixture = (name: string): AiPlan => aiPlanSchema.parse(ANSWERS[name]);
const ctx = {
  candidates: new Set([id(1), id(2)]),
  slots: new Set(['2026-11-25/abend', '2026-11-26/abend']),
};

describe('toPlanProposal', () => {
  it('keeps the known recipe of plan-wish-ok.json and drops the foreign one', () => {
    const { proposal, dropped, comment } = toPlanProposal(fixture('plan-wish-ok.json'), ctx);
    expect(dropped).toBe(1);
    expect(comment).toBe('Heute ohne Pasta.');
    expect(planProposalSchema.parse(proposal)).toEqual({
      format: 'smutje.plan-proposal',
      version: 1,
      source: 'ai',
      comment: 'Heute ohne Pasta.',
      changes: [
        {
          op: 'add',
          date: '2026-11-25',
          mealId: 'abend',
          recipeId: id(1),
          reason: 'Der Kürbis läuft bald ab.',
        },
      ],
    });
  });

  it('gives only the comment of plan-wish-comment.json', () => {
    const { proposal, dropped, comment } = toPlanProposal(fixture('plan-wish-comment.json'), ctx);
    expect(proposal).toBeNull();
    expect(dropped).toBe(0);
    expect(comment).toMatch(/^Aus dem restlichen Kürbis/);
  });

  it('drops places outside the slots, a second entry for one place and entries without recipe and text', () => {
    const entry = { date: '2026-11-25', mealId: 'abend', recipeId: null, text: null, reason: '' };
    const { proposal, dropped } = toPlanProposal(
      {
        entries: [
          { ...entry, mealId: 'mittag', recipeId: id(1) },
          { ...entry, text: '  Essen gehen  ', reason: 'x'.repeat(600) },
          { ...entry, recipeId: id(2) },
          { ...entry, date: '2026-11-26' },
        ],
        comment: '   ',
      },
      ctx,
    );
    expect(dropped).toBe(3);
    expect(proposal?.comment).toBeUndefined();
    expect(proposal?.changes).toEqual([
      {
        op: 'add',
        date: '2026-11-25',
        mealId: 'abend',
        text: 'Essen gehen',
        reason: 'x'.repeat(500),
      },
    ]);
  });

  it('gives nothing for an empty answer', () => {
    expect(toPlanProposal({ entries: [], comment: null }, ctx)).toEqual({
      proposal: null,
      dropped: 0,
      comment: undefined,
    });
  });
});

describe('planFromWishTask', () => {
  const recipe: Recipe = {
    id: id(1),
    status: 'approved',
    title: 'Kürbissuppe',
    basis: { kind: 'person' },
    ingredients: [{ name: 'Kürbis', amount: 300, unit: 'g', foodId: 'kuerbis' }],
    steps: ['Kochen.'],
    tags: [],
    source: { kind: 'editor' },
    reviewNotes: [],
  };
  const pantry: PantryItem[] = [
    {
      id: id(200),
      name: 'Kürbis',
      foodId: 'kuerbis',
      amount: 300,
      unit: 'g',
      locationId: 'kuehlschrank',
      bestBefore: '2026-11-26',
      staple: false,
    },
  ];

  it('has no person and no amount in its parts, and the household is not in the system text', () => {
    const task = planFromWishTask(
      planWishInput({
        wish: 'Heute keine Pasta',
        today: '2026-11-25',
        slots: [{ date: '2026-11-25', mealId: 'abend' }],
        meals: defaultSettings.meals,
        recipes: [recipe],
        perSlot: [
          [
            {
              recipeId: id(1),
              points: 10,
              reasons: [],
              blocks: [],
              blockParams: { veto: { name: 'Testperson' } },
            },
          ],
        ],
        pantry,
        foods: [],
        soonDays: 3,
      }),
    );
    expect(task.name).toBe('plan-from-wish');
    expect(task.system).toBe(PLAN_SYSTEM);
    const text = task.parts.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
    expect(text).toContain('Kürbissuppe');
    expect(text).toContain('Heute keine Pasta');
    expect(text).not.toContain('Testperson');
    expect(text).not.toContain('300');
    expect(task.system).not.toContain('Kürbis');
  });
});

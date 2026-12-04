// Tests „Frag Smutje“ against a real store with an invented AI client and the invented answers in the repository: switched off, at most 50 candidates, no intolerance, no person or amount sent, stored as an AI proposal (M6, ADR-039).
import { beforeEach, describe, expect, it } from 'vitest';
import { planProposalDocSchema } from '../domain/model/plan-proposal.ts';
import type { RecipeDraft } from '../domain/model/schema.ts';
import type { AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { setAiPlanning } from './ai-config.ts';
import type { CommandContext } from './context.ts';
import {
  aiFixture,
  fakeAiClient,
  importStore,
  NOW,
  switchAiOn,
  testContext,
} from './import-test-support.ts';
import { createPantryItem } from './pantry.ts';
import { createPerson, updatePreferences } from './people.ts';
import { askPlanner } from './plan-ai.ts';
import { createPlanEntry } from './plan.ts';
import { previewProposal } from './proposals.ts';
import { createRecipe } from './recipes.ts';

const TODAY = '2026-11-25';
const draft = (title: string, foodId: string): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ name: foodId, amount: 300, unit: 'g', foodId }],
  steps: ['Kochen.'],
  totalMinutes: 20,
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

let store: DocumentStore;
let usage: AiUsageStore;
let ctx: CommandContext;

const made = (result: { ok: boolean; value?: { id: string } }): string => {
  if (!result.ok || result.value === undefined) throw new Error('not created');
  return result.value.id;
};

beforeEach(() => {
  ({ store, usage } = importStore());
  ctx = testContext();
  made(createRecipe(store, ctx, draft('Kürbissuppe', 'kuerbis')));
  made(createRecipe(store, ctx, draft('Erdnussnudeln', 'erdnuss')));
  const person = made(createPerson(store, ctx, { name: 'Testperson' }));
  const prefs = updatePreferences(store, ctx, person, {
    diet: 'all',
    dislikes: [],
    intolerances: ['erdnuss'],
    version: 1,
  });
  if (!prefs.ok) throw new Error('preferences');
  made(
    createPantryItem(store, ctx, {
      name: 'Kürbis',
      foodId: 'kuerbis',
      amount: 300,
      unit: 'g',
      locationId: 'kuehlschrank',
      bestBefore: '2026-11-26',
      staple: false,
    }),
  );
  switchAiOn(store);
});

async function ask(fixture: string, slots = [{ date: TODAY, mealId: 'abend' }]) {
  const ai = fakeAiClient({ recipeAnswer: aiFixture(fixture) });
  const result = await askPlanner(
    { store, usage, client: ai.client, now: NOW },
    ctx,
    { wish: 'Heute keine Pasta', slots },
    TODAY,
  );
  return { result, requests: ai.requests };
}

const sent = (requests: { parts: readonly { type: string; text?: string }[] }[]): string =>
  requests.flatMap((r) => r.parts.map((part) => part.text ?? '')).join('\n');

describe('askPlanner', () => {
  it('finds ai-planning-off while „Planen mit KI“ is off and sends nothing', async () => {
    const { result, requests } = await ask('plan-wish-ok.json');
    expect(result).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'aiPlanning', code: 'ai-planning-off' }],
    });
    expect(requests).toHaveLength(0);
  });

  it('stores the answer as an AI proposal, drops the foreign recipe, leaves out the intolerance', async () => {
    setAiPlanning(store, ctx, 'admin', { on: true });
    const { result, requests } = await ask('plan-wish-ok.json', [
      { date: TODAY, mealId: 'abend' },
      { date: '2026-11-26', mealId: 'abend' },
    ]);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.schemaName).toBe('plan-from-wish');
    const text = sent(requests);
    expect(text).toContain('Kürbissuppe');
    expect(text).not.toContain('Erdnussnudeln');
    expect(text).not.toContain('Testperson');
    expect(text).not.toContain('300');
    if (!result.ok || !result.value.ok) throw new Error('asked');
    expect(result.value).toMatchObject({ dropped: 1, comment: 'Heute ohne Pasta.' });
    const id = result.value.id ?? '';
    const doc = planProposalDocSchema.parse(store.get('plan-proposal', id)?.data);
    expect(doc.proposal.source).toBe('ai');
    expect(doc.proposal.changes).toEqual([
      {
        op: 'add',
        date: TODAY,
        mealId: 'abend',
        recipeId: '00000000-0000-4000-8000-000000000001',
        reason: 'Der Kürbis läuft bald ab.',
      },
    ]);
    expect(previewProposal(store, id, TODAY)?.dropped).toEqual([]);
  });

  it('sends no pantry item that is a household article (P29)', async () => {
    setAiPlanning(store, ctx, 'admin', { on: true });
    made(
      createPantryItem(store, ctx, {
        name: 'Testseife',
        foodId: 'seife',
        locationId: 'vorratsschrank',
        bestBefore: '2026-11-26',
        staple: false,
      }),
    );
    const { requests } = await ask('plan-wish-comment.json');
    expect(requests).toHaveLength(1);
    expect(sent(requests)).toContain('Kürbis');
    expect(sent(requests)).not.toContain('Testseife');
  });

  it('answers a question only with the comment and stores nothing', async () => {
    setAiPlanning(store, ctx, 'admin', { on: true });
    const { result } = await ask('plan-wish-comment.json');
    expect(result).toMatchObject({
      ok: true,
      value: { ok: true, id: null, proposal: null, dropped: 0 },
    });
    expect(store.list('plan-proposal')).toHaveLength(0);
  });

  it('sends at most 50 candidates', async () => {
    setAiPlanning(store, ctx, 'admin', { on: true });
    for (let n = 0; n < 60; n += 1)
      made(createRecipe(store, ctx, draft(`Suppe ${String(n)}`, 'zwiebel')));
    const { requests } = await ask('plan-wish-comment.json');
    const data = sent(requests).split('\n')[1] ?? '';
    const parsed = JSON.parse(data) as { candidates: unknown[] };
    expect(parsed.candidates).toHaveLength(50);
  });

  it('leaves out taken places and finds no-slots when none is left', async () => {
    setAiPlanning(store, ctx, 'admin', { on: true });
    made(
      createPlanEntry(store, ctx, {
        date: TODAY,
        mealId: 'abend',
        text: 'Essen gehen',
        persons: 2,
      }),
    );
    const { result, requests } = await ask('plan-wish-ok.json');
    expect(result).toMatchObject({ ok: false, findings: [{ code: 'no-slots' }] });
    expect(requests).toHaveLength(0);
  });

  it('gives the reason when the AI fails', async () => {
    setAiPlanning(store, ctx, 'admin', { on: true });
    const { result } = await ask('notes-half.json');
    expect(result).toEqual({ ok: true, value: { ok: false, reason: 'bad-answer' } });
  });
});

// Tests the text for a chat and the pasted answer against a real store: at most 150 candidates, no intolerance, areas respected, no names, stored with from.channel paste (Z4, ADR-037, ADR-036).
import { beforeEach, describe, expect, it } from 'vitest';
import { planProposalDocSchema } from '../../domain/model/plan-proposal.ts';
import type { RecipeDraft } from '../../domain/model/schema.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { CommandContext } from '../context.ts';
import { importStore, testContext } from '../import-test-support.ts';
import { createPantryItem } from '../pantry.ts';
import { createPerson, updatePreferences } from '../people.ts';
import { createRecipe } from '../recipes.ts';
import { getSettings, SETTINGS_ID } from '../settings.ts';
import { chatContext, MAX_CHAT_CANDIDATES, pasteProposal } from './chat.ts';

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
let ctx: CommandContext;

function made(result: { ok: boolean; value?: { id: string } }): string {
  if (!result.ok || result.value === undefined) throw new Error('not created');
  return result.value.id;
}
const slots = [{ date: TODAY, mealId: 'abend' }];
function text(request: Parameters<typeof chatContext>[1] = { slots }): string {
  const result = chatContext(store, request, TODAY);
  if (!result.ok) throw new Error(JSON.stringify(result.findings));
  return result.value.text;
}

beforeEach(() => {
  ({ store } = importStore());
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
});

describe('chatContext', () => {
  it('lists the place, the pantry and a recipe, but no intolerance and no name', () => {
    const body = text();
    expect(body).toContain('smutje.plan-proposal');
    expect(body).toContain('(mealId abend)');
    expect(body).toContain('Läuft bald ab: Kürbis (bis 2026-11-26)');
    expect(body).toContain('Kürbissuppe');
    expect(body).not.toContain('Erdnussnudeln');
    expect(body).not.toContain('Testperson');
  });

  it('keeps at most 150 candidates (the limit is a parameter, so that the test stays small)', () => {
    expect(MAX_CHAT_CANDIDATES).toBe(150);
    for (let n = 0; n < 4; n += 1) {
      made(createRecipe(store, ctx, draft(`Gericht ${String(n)}`, 'kuerbis')));
    }
    const result = chatContext(store, { slots }, TODAY, 3);
    if (!result.ok) throw new Error('context');
    const lines = result.value.text.split('\n');
    const start = lines.findIndex((line) => line.startsWith('Rezepte ('));
    expect(lines.length - start - 1).toBe(3);
  });

  it('leaves out pantry, plan, shopping list and diet when their areas are off', () => {
    const current = store.get('settings', SETTINGS_ID);
    const written = store.write({ command: 'settings.update', by: ctx.by, at: ctx.now }, [
      {
        type: 'put',
        kind: 'settings',
        id: SETTINGS_ID,
        expectedVersion: current?.version ?? null,
        data: {
          ...getSettings(store),
          assistant: { pantry: false, plan: false, shopping: false, diet: false },
        },
      },
    ]);
    if (!written.ok) throw new Error('settings');
    const body = text();
    for (const label of [
      'Vorrat:',
      'Läuft bald ab:',
      'Schon geplant:',
      'Einkaufsliste:',
      'Unverträglich',
    ]) {
      expect(body).not.toContain(label);
    }
    expect(body).toContain('Kürbissuppe');
  });

  it('finds an unknown meal and no free place', () => {
    const unknown = chatContext(store, { slots: [{ date: TODAY, mealId: 'mitternacht' }] }, TODAY);
    expect(unknown).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'slots.0.mealId', code: 'unknown-meal' }],
    });
    const past = chatContext(store, { slots: [{ date: '2026-11-01', mealId: 'abend' }] }, TODAY);
    expect(past).toEqual({
      ok: false,
      findings: [{ level: 'error', path: 'slots', code: 'no-slots' }],
    });
  });
});

describe('chatContext, household articles (P29)', () => {
  it('sends no pantry item that is a household article', () => {
    made(
      createPantryItem(store, ctx, {
        name: 'Testseife',
        foodId: 'seife',
        locationId: 'vorratsschrank',
        bestBefore: '2026-11-26',
        staple: false,
      }),
    );
    const body = text();
    expect(body).toContain('Kürbis (bis 2026-11-26)');
    expect(body).not.toContain('Testseife');
  });
});

describe('pasteProposal', () => {
  const answer = (recipeId: string): string =>
    `Hier der Vorschlag:\n\`\`\`json\n${JSON.stringify({
      format: 'smutje.plan-proposal',
      version: 1,
      comment: 'Kürbis zuerst.',
      changes: [{ op: 'add', date: TODAY, mealId: 'abend', recipeId, reason: 'Läuft ab.' }],
    })}\n\`\`\``;

  it('stores the proposal with from.channel paste and source external', () => {
    const recipeId = made(createRecipe(store, ctx, draft('Linsen', 'linsen')));
    const result = pasteProposal(store, ctx, answer(recipeId), TODAY);
    expect(result).toMatchObject({ ok: true, accepted: 1, dropped: [] });
    if (!result.ok) return;
    const doc = planProposalDocSchema.parse(store.get('plan-proposal', result.id)?.data);
    expect(doc.from).toEqual({ channel: 'paste' });
    expect(doc.proposal.source).toBe('external');
  });

  it('names what is wrong with the pasted text', () => {
    expect(pasteProposal(store, ctx, 'Keine Ahnung.', TODAY)).toEqual({
      ok: false,
      code: 'no-json',
    });
    expect(pasteProposal(store, ctx, '{ "a": }', TODAY)).toEqual({ ok: false, code: 'bad-json' });
    expect(pasteProposal(store, ctx, 'x'.repeat(65_537), TODAY)).toEqual({
      ok: false,
      code: 'too-large',
    });
    expect(pasteProposal(store, ctx, '{"a":1}', TODAY)).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(
      pasteProposal(store, ctx, answer('00000000-0000-4000-8000-000000000999'), TODAY),
    ).toMatchObject({ ok: false, code: 'nothing-left' });
  });
});

// Tests the suggestions for a place against a real store: who is present, everyone without `personIds`, pages, the entry itself, findings (P9, ADR-018).
import { beforeEach, describe, expect, it } from 'vitest';
import { suggestResponse } from '../domain/contract/suggest.ts';
import type { Food, RecipeDraft } from '../domain/model/schema.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import type { CommandContext } from './context.ts';
import { createPerson } from './people.ts';
import { createPlanEntry } from './plan.ts';
import { setRating } from './ratings.ts';
import { createRecipe } from './recipes.ts';
import { suggestForSlot, type SuggestInput } from './suggest.ts';
import { SETTINGS_ID } from './settings.ts';
import { defaultSettings } from '../domain/model/settings.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = '2026-11-21';
const zwiebel: Food = {
  id: 'zwiebel',
  name: 'Zwiebel',
  synonyms: [],
  aisle: 'gemuese',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
};
const draft = (title: string): RecipeDraft => ({
  title,
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Zwiebel', foodId: 'zwiebel' }],
  steps: ['Kochen.'],
  totalMinutes: 30,
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});

let store: DocumentStore;
let ctx: CommandContext;
let anna: string;
let ben: string;
let recipes: string[];

const created = (result: { ok: boolean; value?: { id: string } }): string => {
  if (!result.ok || result.value === undefined) throw new Error('not created');
  return result.value.id;
};
const base: SuggestInput = {
  date: '2026-11-24',
  mealId: 'abend',
  mode: 'auto',
  offset: 0,
  limit: 5,
};
const suggest = (over: Partial<SuggestInput> = {}) => {
  const result = suggestForSlot(store, { ...base, ...over }, TODAY);
  if (!result.ok) throw new Error('no suggestions');
  return suggestResponse.parse(result.value);
};

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  let ids = 0;
  ctx = { by: 'crew', now: '2026-11-21T10:00:00.000Z', newId: () => id((ids += 1)) };
  store.write({ command: 'food.seed', by: 'system', at: ctx.now }, [
    { type: 'put', kind: 'food', id: 'zwiebel', expectedVersion: null, data: zwiebel },
  ]);
  anna = created(createPerson(store, ctx, { name: 'Anna' }));
  ben = created(createPerson(store, ctx, { name: 'Ben' }));
  recipes = ['Suppe 1', 'Suppe 2', 'Suppe 3', 'Suppe 4', 'Suppe 5', 'Suppe 6', 'Suppe 7'].map(
    (title) => created(createRecipe(store, ctx, draft(title))),
  );
  const first = recipes[0] ?? '';
  for (const personId of [anna, ben]) {
    const rated = setRating(store, ctx, {
      personId,
      recipeId: first,
      stars: personId === ben ? 1 : 3,
      minDays: null,
      version: null,
    });
    if (!rated.ok) throw new Error('not rated');
  }
});

describe('suggestForSlot', () => {
  it('scores for the persons present only', () => {
    const top = suggest({ personIds: [anna] }).suggestions[0];
    expect(top?.recipeId).toBe(recipes[0]);
    expect(top?.title).toBe('Suppe 1');
    expect(top?.points).toBe(35); // Anna's three stars, a vegetable soup (M8); nothing in the pantry, no season
    expect(top?.reasons).toContainEqual({ code: 'stars', points: 20, params: { count: 1, of: 1 } });
  });

  it('takes everyone without `personIds`, so Ben’s veto counts', () => {
    const auto = suggest();
    expect(auto.total).toBe(6);
    expect(auto.suggestions.map((s) => s.recipeId)).not.toContain(recipes[0]);
    const byHand = suggest({ mode: 'manual', limit: 20 });
    expect(byHand.total).toBe(7);
    expect(byHand.suggestions.at(-1)).toMatchObject({
      recipeId: recipes[0],
      blocks: [{ code: 'veto', params: { name: 'Ben' } }],
    });
  });

  it('pages with `offset` and keeps the order', () => {
    const all = suggest({ mode: 'manual', limit: 20 }).suggestions.map((s) => s.recipeId);
    const second = suggest({ mode: 'manual', offset: 5 });
    expect(second.total).toBe(7);
    expect(second.suggestions.map((s) => s.recipeId)).toEqual(all.slice(5));
  });

  it('counts other plan entries as earlier meals, but not the entry itself', () => {
    const recipeId = recipes[1] ?? '';
    const entryId = created(
      createPlanEntry(store, ctx, { date: '2026-11-22', mealId: 'abend', recipeId, persons: 2 }),
    );
    const others = suggest({ personIds: [anna], limit: 20 }).suggestions;
    expect(others.find((s) => s.recipeId === recipeId)?.reasons).toContainEqual({
      code: 'too-soon',
      points: -30,
      params: { n: 2 },
    });
    const itself = suggest({ personIds: [anna], limit: 20, entryId }).suggestions;
    // Only the vegetables of the health rules are left (M8).
    expect(itself.find((s) => s.recipeId === recipeId)?.points).toBe(15);
  });

  it('names an unknown meal or person', () => {
    const result = suggestForSlot(store, { ...base, mealId: 'nacht', personIds: [id(999)] }, TODAY);
    expect(result).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [
        { level: 'error', path: 'mealId', code: 'unknown-meal' },
        { level: 'error', path: 'personIds.0', code: 'unknown-person' },
      ],
    });
  });
});

describe('suggestForSlot with special days (T4)', () => {
  it('puts a Plätzchen recipe first in Advent and not before it', () => {
    store.write({ command: 'settings.test', by: 'admin', at: ctx.now }, [
      {
        type: 'put',
        kind: 'settings',
        id: SETTINGS_ID,
        expectedVersion: null,
        data: { ...defaultSettings, region: 'BY' },
      },
    ]);
    const cookies = created(
      createRecipe(store, ctx, { ...draft('Vanillekipferl'), tags: ['plaetzchen'] }),
    );
    const advent = suggest({ date: '2026-12-01', limit: 20 }).suggestions;
    expect(advent[0]?.recipeId).toBe(cookies);
    expect(advent[0]?.reasons).toContainEqual({
      code: 'occasion',
      points: 30,
      params: { name: 'Advent', title: 'Advent', days: 0 },
    });
    const before = suggest({ date: '2026-11-27', limit: 20 }).suggestions;
    const found = before.find((s) => s.recipeId === cookies);
    expect(found?.reasons.map((r) => r.code)).not.toContain('occasion');
  });
});

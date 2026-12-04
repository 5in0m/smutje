// Tests the pantry text with an invented AI client: AI answer, line reader without AI, location from the aisle, what is already there, one undoable commit (ADR-031).
import { beforeEach, describe, expect, it } from 'vitest';
import type { AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { fakeAiClient, importStore, NOW, switchAiOn, testContext } from './import-test-support.ts';
import { createPantryItem, listPantry } from './pantry.ts';
import { commitPantryText, previewPantryText } from './pantry-text.ts';
import { undoTx } from './undo.ts';

const TODAY = '2026-11-21';
const TEXT = '2 kg Kartoffeln, 1 l Milch, Butter bis 3.12.';

let store: DocumentStore;
let usage: AiUsageStore;

beforeEach(() => {
  ({ store, usage } = importStore());
});

const answer = JSON.stringify({
  items: [
    { name: 'Kartoffeln', amount: 2, unit: 'kg', bestBefore: null, food: 'kartoffel' },
    { name: 'Milch', amount: 1, unit: 'l', bestBefore: null, food: null },
    { name: 'Butter', amount: null, unit: null, bestBefore: '2026-12-03', food: 'butter' },
    { name: 'Glitzerstaub', amount: 5, unit: 'g', bestBefore: '2026-02-31', food: 'gibt-es-nicht' },
  ],
});

function preview(text = TEXT, options: Parameters<typeof fakeAiClient>[0] = {}) {
  const ai = fakeAiClient(options);
  return previewPantryText({ store, usage, client: ai.client, now: NOW }, text, TODAY).then(
    (result) => ({ ...result, requests: ai.requests }),
  );
}

describe('previewPantryText', () => {
  it('takes the answer of the AI, checks it and matches the foods', async () => {
    switchAiOn(store);
    const result = await preview(TEXT, { recipeAnswer: answer });
    expect(result.ai.used).toBe(true);
    expect(result.requests).toHaveLength(1);
    expect(result.requests[0]?.system).toContain('Today is 2026-11-21');
    expect(result.items.map((item) => [item.name, item.foodId, item.via])).toEqual([
      ['Kartoffeln', 'kartoffel', 'rule'],
      ['Milch', 'milch', 'rule'],
      ['Butter', 'butter', 'rule'],
      ['Glitzerstaub', null, null],
    ]);
    expect(result.items[2]?.bestBefore).toBe('2026-12-03');
    // an impossible date and an unknown food are dropped, the rest stays
    expect(result.items[3]).toEqual({
      name: 'Glitzerstaub',
      foodId: null,
      via: null,
      amount: 5,
      unit: 'g',
      locationId: 'vorratsschrank',
    });
  });

  it('uses the food the AI suggests when the rules find none', async () => {
    switchAiOn(store);
    const text = JSON.stringify({
      items: [{ name: 'Glitzerstaub', amount: null, unit: null, bestBefore: null, food: 'zucker' }],
    });
    const result = await preview('Glitzerstaub', { recipeAnswer: text });
    expect(result.items[0]).toMatchObject({ foodId: 'zucker', via: 'ai' });
  });

  it('reads line by line without the AI and never calls it', async () => {
    const result = await preview();
    expect(result.ai).toEqual({ used: false, costMicroUsd: 0 });
    expect(result.requests).toHaveLength(0);
    expect(result.items).toHaveLength(3);
    expect(result.items[0]).toMatchObject({ name: 'Kartoffeln', amount: 2, unit: 'kg' });
    expect(result.items[2]?.bestBefore).toBe('2026-12-03');
  });

  it('falls back to the line reader when the AI answer is wrong', async () => {
    switchAiOn(store);
    const result = await preview(TEXT, { recipeAnswer: '{"nope":1}' });
    expect(result.ai.used).toBe(false);
    expect(result.ai.failed).toBe('bad-answer');
    expect(result.items).toHaveLength(3);
  });

  it('suggests the location from the aisle of the food', async () => {
    const result = await preview();
    expect(result.items.map((item) => item.locationId)).toEqual([
      'vorratsschrank',
      'kuehlschrank',
      'kuehlschrank',
    ]);
  });

  it('shows what the pantry already holds of the same food', async () => {
    const ctx = testContext();
    createPantryItem(store, ctx, {
      name: 'Milch',
      foodId: 'milch',
      amount: 500,
      unit: 'ml',
      locationId: 'kuehlschrank',
      staple: false,
    });
    createPantryItem(store, ctx, {
      name: 'Milch offen',
      foodId: 'milch',
      amount: 250,
      unit: 'ml',
      locationId: 'kuehlschrank',
      staple: false,
    });
    const result = await preview();
    expect(result.items[1]?.inPantry).toBe('750 ml');
    expect(result.items[0]?.inPantry).toBeUndefined();
  });
});

describe('commitPantryText', () => {
  const items = [
    {
      name: 'Kartoffeln',
      foodId: 'kartoffel',
      amount: 2,
      unit: 'kg',
      locationId: 'vorratsschrank',
    },
    { name: 'Milch', foodId: 'milch', amount: 1, unit: 'l', locationId: 'kuehlschrank' },
    { name: 'Butter', locationId: 'kuehlschrank', bestBefore: '2026-12-03' },
  ];

  it('creates all entries in one transaction and undo removes them all', () => {
    const result = commitPantryText(store, testContext(), { items, corrections: [] });
    if (!result.ok || result.value.tx === null) throw new Error('commit failed');
    expect(result.value.created).toBe(3);
    expect(listPantry(store).items).toHaveLength(3);
    const changes = store.changesOfTx(result.value.tx);
    expect(changes).toHaveLength(3);
    expect(changes[0]?.command).toBe('pantry.create-many');
    expect(undoTx(store, testContext(), result.value.tx).ok).toBe(true);
    expect(listPantry(store).items).toHaveLength(0);
  });

  it('never merges with an existing entry of the same food', () => {
    const ctx = testContext();
    commitPantryText(store, ctx, { items, corrections: [] });
    commitPantryText(store, ctx, { items: items.slice(0, 1), corrections: [] });
    expect(
      listPantry(store).items.filter((entry) => entry.item.foodId === 'kartoffel'),
    ).toHaveLength(2);
  });

  it('rejects the whole commit when one item is wrong and writes nothing', () => {
    const result = commitPantryText(store, testContext(), {
      items: [...items, { name: 'Salz', foodId: 'gibt-es-nicht', locationId: 'nirgends' }],
      corrections: [],
    });
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
    if (!result.ok && result.reason === 'invalid') {
      expect(result.findings.map((f) => [f.path, f.code])).toEqual([
        ['items.3.foodId', 'unknown-food'],
        ['items.3.locationId', 'unknown-location'],
      ]);
    }
    expect(listPantry(store).items).toHaveLength(0);
  });

  it('allows at most 50 items', () => {
    const many = Array.from({ length: 51 }, (_, i) => ({
      name: `Ding ${String(i)}`,
      locationId: 'vorratsschrank',
    }));
    expect(commitPantryText(store, testContext(), { items: many, corrections: [] })).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
  });

  it('learns the corrected spelling in the same command', () => {
    const result = commitPantryText(store, testContext(), {
      items: [{ name: 'Glitzerstaub', foodId: 'zucker', locationId: 'vorratsschrank' }],
      corrections: [{ text: 'Glitzerstaub', foodId: 'zucker' }],
    });
    if (!result.ok || result.value.tx === null) throw new Error('commit failed');
    expect(
      store
        .changesOfTx(result.value.tx)
        .map((change) => change.kind)
        .sort(),
    ).toEqual(['food', 'pantry-item']);
  });
});

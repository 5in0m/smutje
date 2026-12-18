// Tests the suggestion for a new food with an invented AI client: answer, AI off, wrong answer (ADR-031).
import { beforeEach, describe, expect, it } from 'vitest';
import type { AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { suggestFood, suggestFoodExtras, suggestFoodNutrients } from './food-suggest.ts';
import { fakeAiClient, importStore, NOW, switchAiOn } from './import-test-support.ts';

let store: DocumentStore;
let usage: AiUsageStore;

beforeEach(() => {
  ({ store, usage } = importStore());
});

function suggest(name: string, recipeAnswer?: string) {
  const ai = fakeAiClient(recipeAnswer === undefined ? {} : { recipeAnswer });
  return suggestFood({ store, usage, client: ai.client, now: NOW }, name).then((result) => ({
    ...result,
    requests: ai.requests,
  }));
}

describe('suggestFood', () => {
  it('turns the answer into a suggestion and sends only the name', async () => {
    switchAiOn(store);
    const answer = { aisle: 'trockenware', diet: 'vegan', season: [], available: [] };
    const result = await suggest('Buchweizenmehl', JSON.stringify(answer));
    expect(result.suggestion).toEqual({
      aisle: 'trockenware',
      diet: 'vegan',
      season: [],
      available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    });
    expect(result.ai).toEqual({ used: true, costMicroUsd: 1000 });
    expect(result.requests).toHaveLength(1);
    expect(result.requests[0]?.parts).toEqual([{ type: 'text', text: 'Food:\nBuchweizenmehl' }]);
  });

  it('never calls the AI when it is off', async () => {
    const result = await suggest('Buchweizenmehl');
    expect(result.suggestion).toBeNull();
    expect(result.ai).toEqual({ used: false, costMicroUsd: 0 });
    expect(result.requests).toHaveLength(0);
  });

  it('gives no suggestion for an answer outside the schema', async () => {
    switchAiOn(store);
    const answer = { aisle: 'mond', diet: 'vegan', season: [], available: [] };
    const result = await suggest('Buchweizenmehl', JSON.stringify(answer));
    expect(result.suggestion).toBeNull();
    expect(result.ai.failed).toBe('bad-answer');
  });
});

describe('suggestFoodExtras', () => {
  function extras(answer?: string) {
    const ai = fakeAiClient(answer === undefined ? {} : { recipeAnswer: answer });
    return suggestFoodExtras(
      { store, usage, client: ai.client, now: NOW },
      'Kohlrabi',
      'gemuese',
    ).then((result) => ({ ...result, requests: ai.requests }));
  }

  it('turns the answer into measures and groups and sends name and aisle', async () => {
    switchAiOn(store);
    const answer = {
      gPerMl: null,
      stueck: 250,
      zehe: null,
      bund: null,
      scheibe: 9999,
      zweig: null,
      blatt: null,
      stange: null,
      allergens: ['sellerie', 'nuss'],
    };
    const result = await extras(JSON.stringify(answer));
    expect(result.suggestion).toEqual({
      measures: { gPerUnit: { stueck: 250 } },
      allergens: ['sellerie'],
    });
    expect(result.ai).toEqual({ used: true, costMicroUsd: 1000 });
    expect(result.requests[0]?.parts).toEqual([
      { type: 'text', text: 'Food:\nKohlrabi\nAisle: gemuese' },
    ]);
  });

  it('never calls the AI when it is off', async () => {
    const result = await extras();
    expect(result.suggestion).toBeNull();
    expect(result.ai).toEqual({ used: false, costMicroUsd: 0 });
    expect(result.requests).toHaveLength(0);
  });

  it('gives no suggestion for an answer with a missing field', async () => {
    switchAiOn(store);
    const result = await extras(JSON.stringify({ stueck: 80, allergens: [] }));
    expect(result.suggestion).toBeNull();
    expect(result.ai.failed).toBe('bad-answer');
  });
});

describe('suggestFoodNutrients', () => {
  const paprika = {
    kcal: 282,
    protein: 14.1,
    fat: 13,
    satFat: 2.1,
    carbs: 34.9,
    sugar: 10.3,
    fiber: 34.9,
    salt: 0.1,
  };
  function nutrients(answer?: string) {
    const ai = fakeAiClient(answer === undefined ? {} : { recipeAnswer: answer });
    return suggestFoodNutrients(
      { store, usage, client: ai.client, now: NOW },
      'Paprikapulver',
      'gewuerze',
    ).then((result) => ({ ...result, requests: ai.requests }));
  }

  it('turns the answer into values and sends name and aisle', async () => {
    switchAiOn(store);
    const result = await nutrients(JSON.stringify(paprika));
    expect(result.suggestion).toEqual(paprika);
    expect(result.ai).toEqual({ used: true, costMicroUsd: 1000 });
    expect(result.requests[0]?.parts).toEqual([
      { type: 'text', text: 'Food:\nPaprikapulver\nAisle: gewuerze' },
    ]);
  });

  it('never calls the AI when it is off', async () => {
    const result = await nutrients();
    expect(result.suggestion).toBeNull();
    expect(result.ai).toEqual({ used: false, costMicroUsd: 0 });
    expect(result.requests).toHaveLength(0);
  });

  it('gives no suggestion for a missing field or a value out of range', async () => {
    switchAiOn(store);
    const missing = await nutrients(JSON.stringify({ kcal: 100 }));
    expect(missing.suggestion).toBeNull();
    expect(missing.ai.failed).toBe('bad-answer');
    const fat = await nutrients(JSON.stringify({ ...paprika, fat: 150 }));
    expect(fat.suggestion).toBeNull();
    expect(fat.ai.failed).toBe('bad-answer');
  });
});

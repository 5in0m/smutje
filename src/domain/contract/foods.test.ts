// Tests the food formats: a valid list passes; too many entries, unknown fields and version 0 fail (ADR-022).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../foods/catalog.de.ts';
import {
  createFoodRequest,
  createFoodResponse,
  forgetLearnedRequest,
  foodDefaultResponse,
  foodSuggestRequest,
  foodSuggestResponse,
  foodListResponse,
  foodWriteResponse,
  resetFoodRequest,
  updateFoodRequest,
} from './foods.ts';
import { MAX_FOODS } from './sync.ts';

const food = foodCatalog[0];
const entry = { food, version: 1 };

describe('foodListResponse', () => {
  it('accepts a valid list', () => {
    expect(foodListResponse.safeParse({ foods: [entry], invalid: 0 }).success).toBe(true);
  });

  it('rejects more than MAX_FOODS entries', () => {
    const foods = Array.from({ length: MAX_FOODS + 1 }, () => entry);
    expect(foodListResponse.safeParse({ foods, invalid: 0 }).success).toBe(false);
  });

  it('rejects an unknown field and version 0', () => {
    expect(foodListResponse.safeParse({ foods: [entry], invalid: 0, extra: 1 }).success).toBe(
      false,
    );
    expect(foodListResponse.safeParse({ foods: [{ food, version: 0 }], invalid: 0 }).success).toBe(
      false,
    );
  });
});

describe('requests and write answer', () => {
  it('check the version and refuse unknown fields', () => {
    expect(updateFoodRequest.safeParse({ food, version: 1 }).success).toBe(true);
    expect(updateFoodRequest.safeParse({ food, version: 0 }).success).toBe(false);
    expect(resetFoodRequest.safeParse({ version: 2 }).success).toBe(true);
    expect(resetFoodRequest.safeParse({ version: 2, extra: 1 }).success).toBe(false);
    expect(foodWriteResponse.safeParse({ version: 2, tx: 5 }).success).toBe(true);
    expect(foodWriteResponse.safeParse({ id: 'x', version: 2, tx: 5 }).success).toBe(false);
  });
});

describe('foodDefaultResponse', () => {
  it('accepts a food without version and refuses unknown fields', () => {
    expect(foodDefaultResponse.safeParse({ food }).success).toBe(true);
    expect(foodDefaultResponse.safeParse({ food, version: 1 }).success).toBe(false);
  });
});

describe('create, delete and forget', () => {
  it('create takes only a food and answers with a slug id', () => {
    expect(createFoodRequest.safeParse({ food: {} }).success).toBe(true);
    expect(createFoodRequest.safeParse({ food: {}, version: 1 }).success).toBe(false);
    expect(createFoodResponse.safeParse({ id: 'gruenkohl-pesto', version: 1, tx: 3 }).success).toBe(
      true,
    );
    expect(createFoodResponse.safeParse({ id: 'Kein Slug', version: 1, tx: 3 }).success).toBe(
      false,
    );
  });

  it('forget needs text and version', () => {
    expect(forgetLearnedRequest.safeParse({ text: 'x', version: 1 }).success).toBe(true);
    expect(forgetLearnedRequest.safeParse({ text: '', version: 1 }).success).toBe(false);
  });
});

describe('foodSuggestRequest and foodSuggestResponse', () => {
  it('takes a name of 1 to 60 characters', () => {
    expect(foodSuggestRequest.safeParse({ name: 'Buchweizenmehl' }).success).toBe(true);
    expect(foodSuggestRequest.safeParse({ name: '' }).success).toBe(false);
    expect(foodSuggestRequest.safeParse({ name: 'x'.repeat(61) }).success).toBe(false);
  });

  it('accepts a suggestion or null and rejects months outside 1 to 12', () => {
    const ai = { used: true, costMicroUsd: 1000 };
    const suggestion = { aisle: 'trockenware', diet: 'vegan', season: [], available: [1, 2] };
    expect(foodSuggestResponse.safeParse({ suggestion, ai }).success).toBe(true);
    expect(
      foodSuggestResponse.safeParse({
        suggestion: null,
        ai: { used: false, failed: 'bad-answer', costMicroUsd: 0 },
      }).success,
    ).toBe(true);
    expect(
      foodSuggestResponse.safeParse({ suggestion: { ...suggestion, season: [13] }, ai }).success,
    ).toBe(false);
  });
});

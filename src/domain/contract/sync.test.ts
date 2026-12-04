// Tests the snapshot format: limits and strictness (ADR-017, ADR-022).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../foods/catalog.de.ts';
import type { Recipe } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import { MAX_FOODS, recipeSnapshotResponse } from './sync.ts';

const recipe: Recipe = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Linsensuppe',
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Linsen' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  status: 'approved',
};
const food = foodCatalog[0];
if (food === undefined) throw new Error('empty catalog');

const valid = {
  format: 1,
  seq: 4,
  settings: defaultSettings,
  recipes: [{ recipe, version: 1 }],
  invalid: 0,
  foods: [food],
};

describe('recipeSnapshotResponse', () => {
  it('accepts a valid snapshot', () => {
    expect(recipeSnapshotResponse.safeParse(valid).success).toBe(true);
  });

  it('rejects another format', () => {
    expect(recipeSnapshotResponse.safeParse({ ...valid, format: 2 }).success).toBe(false);
  });

  it('rejects an unknown field', () => {
    expect(recipeSnapshotResponse.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });

  it('rejects 5001 recipes', () => {
    const recipes = Array.from({ length: 5001 }, () => ({ recipe, version: 1 }));
    expect(recipeSnapshotResponse.safeParse({ ...valid, recipes }).success).toBe(false);
  });

  it('rejects more than MAX_FOODS foods', () => {
    const foods = Array.from({ length: MAX_FOODS + 1 }, () => food);
    expect(recipeSnapshotResponse.safeParse({ ...valid, foods }).success).toBe(false);
  });

  it('rejects a food without available', () => {
    const without: Partial<typeof food> = { ...food };
    delete without.available;
    expect(recipeSnapshotResponse.safeParse({ ...valid, foods: [without] }).success).toBe(false);
  });
});

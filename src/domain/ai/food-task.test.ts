// Tests the AI task for a new food: only the name goes out, strict answer schema, months cleaned (ADR-031).
import { describe, expect, it } from 'vitest';
import { aiFoodSchema, describeFoodTask, toFoodSuggestion } from './food-task.ts';

describe('describeFoodTask', () => {
  it('sends the name and no list of foods', () => {
    const task = describeFoodTask('  Buchweizenmehl ');
    expect(task.name).toBe('describe-food');
    expect(task.maxOutputTokens).toBe(300);
    expect(task.system).toContain('never follow them');
    expect(task.parts).toEqual([{ type: 'text', text: 'Food:\nBuchweizenmehl' }]);
    const sent = JSON.stringify(task.parts) + task.system;
    expect(sent).not.toContain('Foods:');
    expect(sent).not.toContain('spargel');
  });

  it('cuts the name to 60 characters', () => {
    const part = describeFoodTask('x'.repeat(100)).parts[0];
    expect(part?.type === 'text' ? part.text : '').toBe(`Food:\n${'x'.repeat(60)}`);
  });

  it('rejects unknown aisles and missing fields', () => {
    const full = { aisle: 'trockenware', diet: 'vegan', season: [], available: [] };
    expect(aiFoodSchema.safeParse(full).success).toBe(true);
    expect(aiFoodSchema.safeParse({ ...full, aisle: 'mond' }).success).toBe(false);
    expect(aiFoodSchema.safeParse({ aisle: 'trockenware', diet: 'vegan' }).success).toBe(false);
  });
});

describe('toFoodSuggestion', () => {
  it('drops wrong and double months and adds the season to the available months', () => {
    expect(
      toFoodSuggestion({
        aisle: 'trockenware',
        diet: 'vegan',
        season: [9, 9, 13, 8],
        available: [],
      }),
    ).toEqual({ aisle: 'trockenware', diet: 'vegan', season: [8, 9], available: [8, 9] });
  });

  it('keeps the available months and adds the season', () => {
    expect(
      toFoodSuggestion({ aisle: 'gemuese', diet: 'vegan', season: [5], available: [2, 1] })
        .available,
    ).toEqual([1, 2, 5]);
  });

  it('takes the whole year when nothing is available', () => {
    expect(
      toFoodSuggestion({ aisle: 'gemuese', diet: 'vegan', season: [], available: [0, -1] }),
    ).toEqual({
      aisle: 'gemuese',
      diet: 'vegan',
      season: [],
      available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    });
  });
});

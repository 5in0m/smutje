// Tests the line „Wochenbilanz“: wording, marked numbers, off without the rules (M8, ADR-051).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { PlanEntry, Recipe } from '../domain/model/schema.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import { balancePieces, nutritionLine } from './week-balance.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const GULASCH: Recipe = {
  id: id(1),
  status: 'approved',
  title: 'Gulasch',
  basis: { kind: 'person' },
  ingredients: [{ foodId: 'rinderhack', name: 'Hack', amount: 150, unit: 'g' }],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};
const entry = (n: number, date: string): PlanEntry => ({
  id: id(100 + n),
  date,
  mealId: 'abend',
  recipeId: GULASCH.id,
  persons: 2,
  cooked: false,
});
const input = (entries: PlanEntry[], settings = defaultSettings) => ({
  entries,
  recipes: [GULASCH],
  foods: foodCatalog,
  settings,
  date: '2026-11-25',
});
const line = (pieces: { text: string }[] | undefined) => pieces?.map((p) => p.text).join('');
const warned = (pieces: { text: string; warn: boolean }[] | undefined) =>
  pieces?.filter((p) => p.warn).map((p) => p.text);

describe('balancePieces', () => {
  it('reads the week with two meat dishes and marks what is short', () => {
    const pieces = balancePieces(input([entry(1, '2026-11-23'), entry(2, '2026-11-24')]));
    expect(line(pieces)).toBe(
      'Wochenbilanz: Fleisch 2 von höchstens 2 · Fisch 0 von 1–2 · Hülsenfrüchte 0 von mindestens 1',
    );
    expect(warned(pieces)).toEqual(['0', '0']);
  });

  it('marks a third meat dish and names one number for an equal fish range', () => {
    const settings = {
      ...defaultSettings,
      health: { ...defaultSettings.health, fishMin: 1, fishMax: 1 },
    };
    const three = [1, 2, 3].map((n) => entry(n, `2026-11-2${String(2 + n)}`));
    const pieces = balancePieces(input(three, settings));
    expect(line(pieces)).toContain('Fleisch 3 von höchstens 2 · Fisch 0 von 1 ·');
    expect(warned(pieces)).toEqual(['3', '0', '0']);
  });

  it('is gone when the rules are off', () => {
    const off = { ...defaultSettings, health: { ...defaultSettings.health, on: false } };
    expect(balancePieces(input([], off))).toBeUndefined();
  });
});

describe('nutritionLine', () => {
  const on = { ...defaultSettings, health: { ...defaultSettings.health, on: true } };
  const nutritionInput = (settings: typeof on) => ({
    ...input([entry(1, '2026-11-23')], settings),
    people: [],
  });

  it('is off with the rules off', () => {
    expect(
      nutritionLine({
        ...nutritionInput(on),
        settings: { ...on, health: { ...on.health, on: false } },
      }),
    ).toBeUndefined();
  });

  it('reads the average next to the reference of the default person', () => {
    const text = nutritionLine(nutritionInput(on));
    expect(text).toContain('Je Person und Tag: ');
    expect(text).toContain('(Richtwert 2050 kcal)');
    expect(text).toContain('Salz ');
    expect(text).toContain('(höchstens 3,8 g)');
    expect(text).toContain('(mindestens 30 g)');
    expect(text).toContain('(bis 30 %)');
    expect(text).toContain('(über 50 %)');
    expect(text).toContain('(höchstens 10 %)');
  });

  it('is empty without a planned dish', () => {
    expect(nutritionLine({ ...nutritionInput(on), entries: [] })).toBeUndefined();
  });
});

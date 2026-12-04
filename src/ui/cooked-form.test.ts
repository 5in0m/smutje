// Tests the rows and amounts of the „Gekocht“ dialog with fixed data (ADR-011).
import { describe, expect, it } from 'vitest';
import type { PantryItem } from '../domain/model/schema.ts';
import {
  cookedPath,
  cookRows,
  keepsHint,
  leftoverPortionsOf,
  notCheckedText,
  preparedPath,
  previewUrl,
  takesNothing,
  takesOf,
  unmatchedText,
} from './cooked-form.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item: PantryItem = {
  id: id(10),
  name: 'Spaghetti Nr. 5',
  foodId: 'spaghetti',
  amount: 250,
  unit: 'g',
  locationId: 'vorratsschrank',
};

describe('cookRows', () => {
  it('names the pantry item from the device and the missing amount', () => {
    const rows = cookRows(
      [
        {
          ingredientName: 'Spaghetti',
          foodId: 'spaghetti',
          amount: 400,
          unit: 'g',
          pantryItemId: id(10),
          take: 250,
          shortBy: 150,
        },
        { ingredientName: 'Butter', foodId: 'butter', amount: 0.5, unit: 'kg', shortBy: 0.5 },
      ],
      [item],
    );
    expect(rows).toEqual([
      {
        ingredient: 'Spaghetti',
        pantryItemId: id(10),
        itemName: 'Spaghetti Nr. 5',
        unit: 'g',
        take: '250',
        short: '150 g fehlen im Vorrat',
      },
      {
        ingredient: 'Butter',
        itemName: 'Butter',
        unit: 'kg',
        take: '',
        short: '0,5 kg fehlen im Vorrat',
      },
    ]);
  });
});

describe('takesOf', () => {
  const row = (take: string, pantryItemId: string | null = id(10)) => ({
    ingredient: 'Spaghetti',
    ...(pantryItemId === null ? {} : { pantryItemId }),
    itemName: 'Spaghetti',
    take,
    short: '',
  });

  it('reads a decimal comma and leaves out empty, zero and rows without item', () => {
    expect(takesOf([row('0,5'), row(''), row('0', id(11)), row('3', null)])).toEqual([
      { pantryItemId: id(10), take: 0.5 },
    ]);
  });

  it('refuses what is not an amount', () => {
    expect(takesOf([row('viel')])).toBeUndefined();
    expect(takesOf([row('-1')])).toBeUndefined();
  });

  it('takesNothing is true without rows or with only 0, false with an amount or an invalid one', () => {
    expect(takesNothing([])).toBe(true);
    expect(takesNothing([row('0'), row('')])).toBe(true);
    expect(takesNothing([row('0,5')])).toBe(false);
    expect(takesNothing([row('viel')])).toBe(false);
  });

  it('unmatchedText names the ingredients without a food', () => {
    expect(unmatchedText([])).toBe('');
    expect(unmatchedText(['Hausgewürz', 'Brühe'])).toBe(
      'Ohne Lebensmittel, darum nicht abgezogen: Hausgewürz, Brühe',
    );
  });
});

describe('leftoverPortionsOf', () => {
  it('is null when off, a whole number from 1 to 50 when on, else undefined', () => {
    expect(leftoverPortionsOf(false, 'abc')).toBeNull();
    expect(leftoverPortionsOf(true, '2')).toBe(2);
    expect(leftoverPortionsOf(true, ' 50 ')).toBe(50);
    expect(leftoverPortionsOf(true, '0')).toBeUndefined();
    expect(leftoverPortionsOf(true, '51')).toBeUndefined();
    expect(leftoverPortionsOf(true, '1,5')).toBeUndefined();
    expect(leftoverPortionsOf(true, '')).toBeUndefined();
  });
});

describe('previewUrl and cookedPath', () => {
  const entry = { kind: 'entry', entryId: id(1) } as const;
  const recipe = {
    kind: 'recipe',
    recipeId: id(2),
    persons: 3,
    date: '2026-11-24',
    mealId: 'abend',
  } as const;

  it('asks for all ingredients without `only`, for the ticked ones with it', () => {
    expect(previewUrl(entry)).toBe(`/api/plan/${id(1)}/cooking`);
    expect(previewUrl(entry, [5, 0, 2])).toBe(`/api/plan/${id(1)}/cooking?zutaten=0,2,5`);
    expect(previewUrl(entry, [])).toBe(`/api/plan/${id(1)}/cooking?zutaten=`);
  });

  it('sends persons and a multiple for a recipe', () => {
    expect(previewUrl(recipe, [1])).toBe(`/api/recipes/${id(2)}/cooking?personen=3&zutaten=1`);
    expect(previewUrl({ ...recipe, multiple: 1.5 })).toBe(
      `/api/recipes/${id(2)}/cooking?personen=3&vielfaches=1.5`,
    );
  });

  it('books at the plan entry or at the recipe', () => {
    expect(cookedPath(entry)).toBe(`/api/plan/${id(1)}/cooked`);
    expect(cookedPath(recipe)).toBe(`/api/recipes/${id(2)}/cooked`);
    expect(preparedPath(entry)).toBe(`/api/plan/${id(1)}/prepared`);
    expect(preparedPath(recipe)).toBe(`/api/recipes/${id(2)}/prepared`);
  });
});

describe('notCheckedText', () => {
  it('names the unticked ingredients, nothing when all are ticked', () => {
    expect(notCheckedText(['Spaghetti', 'Salz'])).toBe(
      'Nicht abgehakt, wird nicht abgezogen: Spaghetti, Salz',
    );
    expect(notCheckedText([])).toBe('');
  });
});

describe('keepsHint', () => {
  const keeping = { leftoverDays: 3, frozenDays: 120 };

  it('says until when the dish keeps if that reaches the planned day', () => {
    expect(keepsHint('2026-12-07', '2026-12-09', 'kuehlschrank', 'Kühlschrank', keeping)).toBe(
      'Hält bis Donnerstag, 10.12.',
    );
  });

  it('warns when it keeps less than until the planned day', () => {
    expect(keepsHint('2026-12-07', '2026-12-12', 'kuehlschrank', 'Kühlschrank', keeping)).toBe(
      'Im Kühlschrank hält es nur bis Donnerstag, 10.12., geplant ist es für Samstag, 12.12. Lieber in den Tiefkühler?',
    );
  });

  it('keeps for the freezer days in the freezer', () => {
    expect(keepsHint('2026-12-07', '2026-12-12', 'tiefkuehler', 'Tiefkühler', keeping)).toBe(
      'Hält bis Dienstag, 6.4.',
    );
  });
});

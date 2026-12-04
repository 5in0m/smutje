// Tests the rows of „Wird knapp“: text, line to add, key, limit (V11).
import { describe, expect, it } from 'vitest';
import type { ShortItem } from '../domain/model/keep.ts';
import type { Food } from '../domain/model/schema.ts';
import { keepRows } from './keep-today.ts';

const food = (id: string, name: string): Food => ({
  id,
  name,
  synonyms: [],
  aisle: 'kuehlregal',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegetarian',
});

describe('keepRows', () => {
  it('says what is missing and puts food, amount and unit on the line', () => {
    const short: ShortItem[] = [
      { food: food('milch', 'Milch'), missing: { amount: 2, unit: 'packung' }, have: 0 },
    ];
    expect(keepRows(short)).toEqual([
      {
        foodId: 'milch',
        name: 'Milch',
        text: 'noch 2 Packungen',
        choice: { name: 'Milch', foodId: 'milch', amount: 2, unit: 'packung' },
        key: 'milch|packung',
      },
    ]);
  });

  it('says „Keins mehr da“ without a minimum and adds the line without amount', () => {
    const [row] = keepRows([{ food: food('salz', 'Salz'), have: 0 }]);
    expect(row).toMatchObject({
      text: 'Keins mehr da',
      choice: { name: 'Salz', foodId: 'salz' },
      key: 'salz|-',
    });
    expect(row?.choice).not.toHaveProperty('amount');
  });
});

// Tests the helpers of the pantry text: rows, food change with location, commit body with corrections (ADR-031).
import { describe, expect, it } from 'vitest';
import type { PantryTextItem } from '../domain/contract/pantry.ts';
import type { Food } from '../domain/model/schema.ts';
import { rowsOf, selectedCount, textCommitBody, withFood, type TextRow } from './pantry-text.ts';

function rowAt(rows: readonly TextRow[], index: number): TextRow {
  const row = rows[index];
  if (row === undefined) throw new Error(`no row ${String(index)}`);
  return row;
}

const items: PantryTextItem[] = [
  {
    name: 'Kartoffeln',
    foodId: 'kartoffel',
    via: 'rule',
    amount: 1.5,
    unit: 'kg',
    locationId: 'vorratsschrank',
  },
  {
    name: 'Glitzerstaub',
    foodId: null,
    via: null,
    locationId: 'vorratsschrank',
    bestBefore: '2026-12-03',
  },
];
const locations = [{ id: 'vorratsschrank' }, { id: 'kuehlschrank' }];
const foods = [{ id: 'butter', name: 'Butter', aisle: 'kuehlregal' }] as Food[];

describe('rows and commit body', () => {
  it('shows the amount with a decimal comma and sends it as a number', () => {
    const rows = rowsOf(items);
    expect(rows[0]?.amount).toBe('1,5');
    expect(textCommitBody(rows)).toEqual({
      items: [
        {
          name: 'Kartoffeln',
          locationId: 'vorratsschrank',
          amount: 1.5,
          unit: 'kg',
          foodId: 'kartoffel',
        },
        { name: 'Glitzerstaub', locationId: 'vorratsschrank', bestBefore: '2026-12-03' },
      ],
      corrections: [],
    });
  });

  it('leaves out unticked rows and remembers a food chosen by hand', () => {
    const rows = rowsOf(items);
    rows[0] = { ...rowAt(rows, 0), selected: false };
    rows[1] = withFood(rowAt(rows, 1), 'butter', foods, locations);
    expect(rows[1].via).toBeNull();
    expect(rows[1].locationId).toBe('kuehlschrank');
    expect(selectedCount(rows)).toBe(1);
    const body = textCommitBody(rows);
    expect(body.items).toHaveLength(1);
    expect(body.corrections).toEqual([{ text: 'Glitzerstaub', foodId: 'butter' }]);
  });

  it('sends an unreadable amount as text', () => {
    const rows = rowsOf(items);
    rows[0] = { ...rowAt(rows, 0), amount: 'viel' };
    expect(textCommitBody(rows).items[0]?.['amount']).toBe('viel');
  });
});

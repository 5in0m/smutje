// Tests the rows and the request of the stocktake: only ticked rows are kept, amounts read with a comma, bad amounts stay out, progress survives broken storage (ADR-012).
import { describe, expect, it } from 'vitest';
import type { PantryItem } from '../domain/model/schema.ts';
import { readDone, requestOf, rowsOf, writeDone, type StocktakeRow } from './stocktake-form.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const butter: PantryItem = {
  id: id(1),
  name: 'Butter',
  amount: 250,
  unit: 'g',
  locationId: 'kuehlschrank',
};
const milk: PantryItem = { id: id(2), name: 'Milch', locationId: 'kuehlschrank' };
const salt: PantryItem = { id: id(3), name: 'Salz', locationId: 'kuehlschrank' };
const rice: PantryItem = { id: id(4), name: 'Reis', locationId: 'vorratsschrank' };

const first = (rows: StocktakeRow[]): StocktakeRow => {
  const row = rows[0];
  if (row === undefined) throw new Error('no row');
  return row;
};

describe('rowsOf', () => {
  it('takes the items of one location, none ticked, amount with a comma', () => {
    const rows = rowsOf([{ ...butter, amount: 1.5 }, milk, rice], 'kuehlschrank');
    expect(rows.map((row) => [row.item.name, row.kept, row.amount])).toEqual([
      ['Butter', false, '1,5'],
      ['Milch', false, ''],
    ]);
  });
});

describe('requestOf', () => {
  it('keeps only ticked rows, also a food that must never run out, with the typed amount and date', () => {
    const rows = rowsOf([butter, milk, salt], 'kuehlschrank');
    rows.splice(0, 1, { ...first(rows), kept: true, amount: '125,5', bestBefore: '2026-12-01' });
    expect(requestOf('kuehlschrank', rows, []).request).toEqual({
      locationId: 'kuehlschrank',
      kept: [{ id: butter.id, amount: 125.5, unit: 'g', bestBefore: '2026-12-01' }],
      added: [],
    });
  });

  it('names the rows whose typed amount does not read or is not above 0 (Q3)', () => {
    const rows = rowsOf([butter], 'kuehlschrank');
    rows.splice(0, 1, { ...first(rows), kept: true, amount: 'abc' });
    const body = requestOf('kuehlschrank', rows, []);
    expect(body.request.kept).toEqual([{ id: butter.id }]);
    expect(body.invalid).toEqual([butter.id]);
    rows.splice(0, 1, { ...first(rows), amount: '0' });
    expect(requestOf('kuehlschrank', rows, []).invalid).toEqual([butter.id]);
  });

  it('reads 1.000 as a thousand and an empty or unticked row as fine', () => {
    const rows = rowsOf([butter, milk], 'kuehlschrank');
    rows.splice(0, 1, { ...first(rows), kept: true, amount: '1.000' });
    const body = requestOf('kuehlschrank', rows, []);
    expect(body.request.kept).toEqual([{ id: butter.id, amount: 1000, unit: 'g' }]);
    expect(body.invalid).toEqual([]);
  });
});

describe('progress', () => {
  it('reads what was written and survives missing or broken storage', () => {
    let saved = '';
    writeDone(
      {
        setItem: (_k, v) => {
          saved = v;
        },
      },
      ['kuehlschrank'],
    );
    expect(readDone({ getItem: () => saved })).toEqual(['kuehlschrank']);
    expect(readDone({ getItem: () => 'kaputt' })).toEqual([]);
    expect(readDone(undefined)).toEqual([]);
    expect(() => {
      writeDone(
        {
          setItem: () => {
            throw new Error('full');
          },
        },
        ['x'],
      );
    }).not.toThrow();
  });
});

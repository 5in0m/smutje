// Tests the line reader of the pantry text with a fixed date (today = 2026-11-21) (ADR-031).
import { describe, expect, it } from 'vitest';
import { MAX_PANTRY_LINES, parsePantryText } from './pantry-text.ts';

const TODAY = '2026-11-21';

describe('parsePantryText', () => {
  it('splits at commas with a space and reads amount, unit and best-before date', () => {
    expect(parsePantryText('2 kg Kartoffeln, 1 l Milch, Butter bis 3.12.', TODAY)).toEqual([
      { name: 'Kartoffeln', amount: 2, unit: 'kg' },
      { name: 'Milch', amount: 1, unit: 'l' },
      { name: 'Butter', bestBefore: '2026-12-03' },
    ]);
  });

  it('splits at line breaks and semicolons and drops empty parts', () => {
    const lines = parsePantryText('Eier\r\n\n Salz ; Zucker,  , Reis\n', TODAY);
    expect(lines.map((line) => line.name)).toEqual(['Eier', 'Salz', 'Zucker', 'Reis']);
  });

  it('keeps a decimal comma inside one line', () => {
    expect(parsePantryText('1,5 kg Mehl', TODAY)).toEqual([
      { name: 'Mehl', amount: 1.5, unit: 'kg' },
    ]);
  });

  it('takes the next such date without a year, today included', () => {
    expect(parsePantryText('Joghurt MHD 3.1.', TODAY)[0]?.bestBefore).toBe('2027-01-03');
    expect(parsePantryText('Käse bis 21.11.', TODAY)[0]?.bestBefore).toBe('2026-11-21');
    expect(parsePantryText('Käse bis 20.11.', TODAY)[0]?.bestBefore).toBe('2027-11-20');
  });

  it('finds the next leap day', () => {
    expect(parsePantryText('Ei bis 29.2.', TODAY)[0]?.bestBefore).toBe('2028-02-29');
  });

  it('reads a year with four or two digits and any case', () => {
    expect(parsePantryText('Reis bis 5.3.2028', TODAY)[0]).toEqual({
      name: 'Reis',
      bestBefore: '2028-03-05',
    });
    expect(parsePantryText('Reis mhd 05.03.28', TODAY)[0]?.bestBefore).toBe('2028-03-05');
    expect(parsePantryText('Reis BIS 5.3.2028', TODAY)[0]?.bestBefore).toBe('2028-03-05');
  });

  it('leaves an impossible date in the name', () => {
    expect(parsePantryText('Sahne bis 31.2.', TODAY)).toEqual([{ name: 'Sahne bis 31.2.' }]);
    expect(parsePantryText('Sahne bis 31.2.2027', TODAY)).toEqual([
      { name: 'Sahne bis 31.2.2027' },
    ]);
  });

  it('reads amount, unit and date in one line', () => {
    expect(parsePantryText('500 g Quark bis 1.12.', TODAY)).toEqual([
      { name: 'Quark', amount: 500, unit: 'g', bestBefore: '2026-12-01' },
    ]);
  });

  it('keeps at most 50 lines', () => {
    const text = Array.from({ length: 60 }, (_, i) => `Ding ${String(i + 1)}`).join('\n');
    const lines = parsePantryText(text, TODAY);
    expect(MAX_PANTRY_LINES).toBe(50);
    expect(lines).toHaveLength(50);
    expect(lines[49]?.name).toBe('Ding 50');
  });

  it('returns nothing for empty text', () => {
    expect(parsePantryText('  \n ', TODAY)).toEqual([]);
  });
});

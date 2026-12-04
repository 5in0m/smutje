// Tests the BLS converter with an invented three-row table: no real BLS values (M11, ADR-060).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildValuesFile,
  findColumns,
  parseCsv,
  rowToNutrients,
  type Columns,
} from './bls-nutrients.ts';

const table = parseCsv(readFileSync(new URL('./fixtures/bls-sample.csv', import.meta.url), 'utf8'));
const columnsOf = (): Columns => {
  const header = table[0] ?? [];
  const found = findColumns(header);
  if (!found.ok) throw new Error(found.error);
  return found.value;
};

describe('parseCsv', () => {
  it('handles quotes, commas in cells and CRLF', () => {
    expect(parseCsv('a,"b,c","d ""e"""\r\n1,2,3\r\n')).toEqual([
      ['a', 'b,c', 'd "e"'],
      ['1', '2', '3'],
    ]);
  });
  it('reads the fixture as four rows', () => {
    expect(table).toHaveLength(5);
  });
});

describe('findColumns', () => {
  it('finds all columns by the start of the header', () => {
    const c = columnsOf();
    expect(c.code).toBe(0);
    expect(c.kcal).toBe(3);
  });
  it('names a missing column', () => {
    expect(findColumns(['BLS Code', 'Lebensmittelbezeichnung'])).toEqual({
      ok: false,
      error: 'Spalte fehlt: kcal',
    });
  });
});

describe('rowToNutrients', () => {
  it('rounds to one decimal and derives salt from sodium', () => {
    const r = rowToNutrients(columnsOf(), table[1] ?? []);
    expect(r).toEqual({
      ok: true,
      value: {
        kcal: 52.4,
        protein: 0.3,
        fat: 0.2,
        satFat: 0,
        carbs: 11.7,
        sugar: 10.5,
        fiber: 2,
        salt: 0,
      },
    });
  });
  it('counts TR, <LOD and <LOQ as zero and converts 640 mg sodium to 1.6 g salt', () => {
    const r = rowToNutrients(columnsOf(), table[2] ?? []);
    expect(r).toEqual({
      ok: true,
      value: {
        kcal: 741,
        protein: 0.7,
        fat: 81,
        satFat: 52.2,
        carbs: 0,
        sugar: 0,
        fiber: 0,
        salt: 1.6,
      },
    });
  });
  it('reads numbers in exponent notation', () => {
    const r = rowToNutrients(columnsOf(), table[4] ?? []);
    expect(r).toEqual({
      ok: true,
      value: {
        kcal: 120,
        protein: 0,
        fat: 0.1,
        satFat: 0,
        carbs: 59.9,
        sugar: 59.9,
        fiber: 0,
        salt: 0,
      },
    });
  });
  it('fails on an undetermined value and names code and column', () => {
    expect(rowToNutrients(columnsOf(), table[3] ?? [])).toEqual({
      ok: false,
      error: 'Z300000: Wert in Spalte sodium unbrauchbar',
    });
  });
});

describe('buildValuesFile', () => {
  it('writes sorted entries with source and licence in the head', () => {
    const r = buildValuesFile(table, { butter: 'Z200000', 'apfel-x': 'Z100000' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toContain('CC BY 4.0');
    expect(r.value).toContain('Max Rubner-Institut (2025)');
    expect(r.value.indexOf("'apfel-x'")).toBeLessThan(r.value.indexOf('butter:'));
    expect(r.value).toContain('butter: { kcal: 741, protein: 0.7');
  });
  it('aborts with a message when a code is missing', () => {
    expect(buildValuesFile(table, { brot: 'Z999999' })).toEqual({
      ok: false,
      error: 'brot: BLS-Code Z999999 fehlt in der Datei',
    });
  });
  it('aborts on an empty table', () => {
    expect(buildValuesFile([], {}).ok).toBe(false);
  });
});

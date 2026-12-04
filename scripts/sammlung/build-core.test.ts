// Tests of the base stock build with invented capture files (ADR-010).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { recipeExchangeSchema } from '../../src/domain/model/schema.ts';
import { captureFileSchema, type CaptureFile } from './capture-schema.ts';
import { buildBestand } from './build-core.ts';

const load = (file: string): CaptureFile =>
  captureFileSchema.parse(
    JSON.parse(readFileSync(new URL(`fixtures/${file}`, import.meta.url), 'utf8')),
  );
const first = load('Erfundenes Kochbuch.p001-003.json');
const second = load('Erfundenes Kochbuch.p004-005.json');
const built = buildBestand([first, second]);
const byKey = (key: string) => built.exchange.recipes.find((r) => r.source.key === key);

describe('buildBestand', () => {
  it('counts recipes, merges and duplicate notes', () => {
    expect(built.stats.recipesIn).toBe(5);
    expect(built.stats.recipesOut).toBe(4);
    expect(built.stats.merged).toBe(1);
    expect(built.stats.notesByCode.duplicate).toBe(2);
    expect(built.findings).toEqual([]);
  });

  it('notes the second location in the kept recipe', () => {
    expect(byKey('pdf:Erfundenes Kochbuch.pdf#2')?.notes).toBe(
      'Auch in: Erfundenes Kochbuch.pdf S. 4',
    );
  });

  it('converts "für 4 Personen" to one person', () => {
    const soup = byKey('pdf:Erfundenes Kochbuch.pdf#2');
    expect(soup?.ingredients[0]).toMatchObject({ name: 'Linsen', amount: 62.5, unit: 'g' });
    expect(soup?.sourceServings).toBe(4);
  });

  it('keeps a fixed basis for "ca. 30 Stück"', () => {
    expect(byKey('pdf:Erfundenes Kochbuch.pdf#3')?.basis).toEqual({
      kind: 'fixed',
      amount: 30,
      unit: 'Stück',
    });
  });

  it('assumes 4 persons without a yield and notes it', () => {
    const quark = byKey('pdf:Erfundenes Kochbuch.pdf#3-2');
    expect(quark?.basis).toEqual({ kind: 'person' });
    expect(quark?.sourceServings).toBe(4);
    expect(quark?.reviewNotes.map((n) => n.code)).toEqual(['unreadable', 'basis']);
  });

  it('marks all recipes as to be reviewed and builds a valid exchange', () => {
    expect(built.exchange.recipes.every((r) => r.status === 'review')).toBe(true);
    expect(recipeExchangeSchema.safeParse(built.exchange).success).toBe(true);
  });

  it('gives the same output twice', () => {
    expect(JSON.stringify(buildBestand([first, second]).exchange)).toBe(
      JSON.stringify(built.exchange),
    );
    expect(JSON.stringify(buildBestand([second, first]).exchange)).toBe(
      JSON.stringify(built.exchange),
    );
  });
});

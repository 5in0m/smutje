// Tests of the capture check and the closing of a PDF (ADR-010).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkCapture } from './check-core.ts';
import { summarize } from './done-core.ts';

const name = 'Erfundenes Kochbuch.p001-003.json';
const fixture = JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')) as {
  recipes: { page: number; ingredients: string[] }[];
};
const copy = (): typeof fixture => structuredClone(fixture);

describe('checkCapture', () => {
  it('passes the fixture', () => {
    expect(checkCapture(name, fixture)).toEqual([]);
  });

  it('finds a wrong file name', () => {
    expect(checkCapture('Erfundenes Kochbuch.p001-020.json', fixture)).toEqual([
      { path: 'sourceFile', code: 'name-mismatch' },
    ]);
  });

  it('finds a page outside the section', () => {
    const data = copy();
    data.recipes = data.recipes.map((r, i) => (i === 0 ? { ...r, page: 9 } : r));
    expect(checkCapture(name, data)).toEqual([{ path: 'recipes.0.page', code: 'page-outside' }]);
  });

  it('finds an empty ingredient line', () => {
    const data = copy();
    data.recipes = data.recipes.map((r, i) =>
      i === 0 ? { ...r, ingredients: [r.ingredients[0] ?? '', '  '] } : r,
    );
    expect(checkCapture(name, data)).toEqual([
      { path: 'recipes.0.ingredients.1', code: 'empty-ingredient' },
    ]);
  });
});

describe('summarize', () => {
  it('needs at least one section', () => {
    expect(summarize([])).toEqual({ ok: false, findings: ['no-sections'] });
  });

  it('refuses when a section fails the check', () => {
    const result = summarize([{ fileName: 'Anders.p001-003.json', data: fixture }]);
    expect(result.ok).toBe(false);
  });

  it('counts recipes, skipped pages and notes', () => {
    expect(summarize([{ fileName: name, data: fixture }])).toEqual({
      ok: true,
      summary: { sections: 1, recipes: 3, skipped: 1, reviewNotes: 1 },
    });
  });
});

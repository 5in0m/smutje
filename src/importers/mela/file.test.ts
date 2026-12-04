// Tests reading Mela files: single recipe, collection with a broken entry, other types (ADR-010).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readMelaFile } from './file.ts';
import { makeZip } from './test-zip.ts';

const read = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const bytes = (text: string) => new TextEncoder().encode(text);

const collection = () =>
  makeZip([
    { name: 'eins.melarecipe', data: read('einfach.melarecipe'), method: 8 },
    { name: 'kaputt.melarecipe', data: bytes('{nicht json'), method: 8 },
    { name: 'zwei.md', data: read('einfach.md'), method: 0 },
    { name: 'notiz.txt', data: bytes('egal'), method: 0 },
    { name: '__MACOSX/._eins.melarecipe', data: bytes('x'), method: 0 },
  ]);

describe('readMelaFile', () => {
  it('reads a single recipe and a Markdown file', () => {
    const json = readMelaFile('a.melarecipe', read('einfach.melarecipe'));
    expect(json.recipes.map((r) => r.title)).toEqual(['Erfundener Bohneneintopf']);
    expect(json.findings).toEqual([
      { level: 'warning', path: 'a.melarecipe', code: 'images-skipped', params: { count: 1 } },
    ]);
    const markdown = readMelaFile('b.MD', read('einfach.md'));
    expect(markdown.recipes.map((r) => r.title)).toEqual(['Erfundene Kürbissuppe']);
  });

  it('reads a collection, skips a broken entry and names it in a finding', () => {
    const result = readMelaFile('sammlung.melarecipes', collection());
    expect(result.recipes.map((r) => r.title)).toEqual([
      'Erfundener Bohneneintopf',
      'Erfundene Kürbissuppe',
    ]);
    expect(result.findings.filter((f) => f.level === 'error')).toEqual([
      { level: 'error', path: 'kaputt.melarecipe', code: 'invalid-json' },
    ]);
  });

  it('rejects unknown file types', () => {
    expect(readMelaFile('rezept.txt', bytes('x'))).toEqual({
      recipes: [],
      findings: [{ level: 'error', path: 'rezept.txt', code: 'unknown-file-type' }],
    });
  });

  it('rejects a whole archive that is unsafe', () => {
    const zip = makeZip([{ name: '../x.melarecipe', data: bytes('{}'), method: 0 }]);
    const result = readMelaFile('s.melarecipes', zip);
    expect(result.recipes).toEqual([]);
    expect(result.findings).toEqual([
      { level: 'error', path: '../x.melarecipe', code: 'unsafe-path' },
    ]);
  });

  it('gives the same result for the same archive', () => {
    const first = readMelaFile('s.melarecipes', collection());
    const second = readMelaFile('s.melarecipes', collection());
    expect(second).toEqual(first);
    expect(first.recipes.map((r) => r.source.key)).toEqual([
      'mela:erfunden-bohneneintopf-0001',
      'mela:https://example.org/kuerbis',
    ]);
  });
});

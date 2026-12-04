// Tests that every button and every link styled as a button carries a tip, every long-press button a `tip` and every symbol button an `aria-label` (P29, ADR-050).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const UI = import.meta.dirname;

/** Files not yet converted; empty since U9 and stays empty, a new page gets its tips at once. Paths from `src/ui/`. */
const TIP_TODO: readonly string[] = [];

function svelteFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'sw' ? [] : svelteFiles(full);
    return entry.name.endsWith('.svelte') ? [full] : [];
  });
}

/** The text of the tag that opens at `start`, up to its `>` outside of `{…}` and quotes. */
function openingTag(source: string, start: number): string {
  let depth = 0;
  let quote = '';
  for (let index = start + 1; index < source.length; index += 1) {
    const char = source[index];
    if (quote !== '') {
      if (char === quote) quote = '';
    } else if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (depth === 0 && (char === '"' || char === "'")) quote = char;
    else if (depth === 0 && char === '>') return source.slice(start, index + 1);
  }
  return source.slice(start);
}

/** What is missing, as `file:line what`; comments do not count. */
function missingTips(file: string, source: string): string[] {
  const text = source.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));
  const found: string[] = [];
  const line = (index: number): number => text.slice(0, index).split('\n').length;
  for (const match of text.matchAll(/<(button|a|HoldButton)(?=[\s>])/g)) {
    const tag = openingTag(text, match.index);
    const where = `${file}:${String(line(match.index))}`;
    const name = match[1];
    if (name === 'button' && !tag.includes('use:tip='))
      found.push(`${where} button without use:tip`);
    if (name === 'a' && /class=["'{`]+button/.test(tag) && !tag.includes('use:tip='))
      found.push(`${where} link button without use:tip`);
    if (name === 'HoldButton' && !/\stip=/.test(tag)) found.push(`${where} HoldButton without tip`);
    if (tag.includes('icon-button') && !tag.includes('aria-label='))
      found.push(`${where} icon-button without aria-label`);
  }
  return found;
}

describe('missingTips', () => {
  it('finds a button, a link button, a long-press button and a symbol button without help', () => {
    const source = [
      '<!-- <button> in a comment -->',
      '<button onclick={() => (a > b ? 1 : 2)}>Ja</button>',
      '<a class="button ghost" href="/x">X</a>',
      '<a href="/y">Y</a>',
      '<HoldButton label="Kochen" />',
      '<button class="icon-button" use:tip={t}><Plus /></button>',
      '<button use:tip={de.tips.a}>Gut</button>',
    ].join('\n');
    expect(missingTips('X.svelte', source)).toEqual([
      'X.svelte:2 button without use:tip',
      'X.svelte:3 link button without use:tip',
      'X.svelte:5 HoldButton without tip',
      'X.svelte:6 icon-button without aria-label',
    ]);
  });
});

it('gives every button on converted pages a tip (ADR-050)', () => {
  const missing = svelteFiles(UI)
    .map((full) => path.relative(UI, full).split(path.sep).join('/'))
    .filter((file) => !TIP_TODO.includes(file))
    .flatMap((file) => missingTips(file, readFileSync(path.join(UI, file), 'utf8')));
  expect(missing).toEqual([]);
});

it('lists only files that exist in TIP_TODO', () => {
  for (const file of TIP_TODO) expect(existsSync(path.join(UI, file)), file).toBe(true);
});

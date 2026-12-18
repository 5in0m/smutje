// Tests that theme.css carries every colour and shape value of theme.ts (ARCHITECTURE.md §8, step U1).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { shape, theme } from './theme.ts';

const css = readFileSync(path.join(import.meta.dirname, 'theme.css'), 'utf8').toLowerCase();

/** The light block (`:root`), the dark block of the media query and the block forced by the choice under „Ich“ (step U11). */
const media = css.indexOf('@media (prefers-color-scheme: dark)');
const forcedAt = css.indexOf(":root[data-theme='dark']");
const blocks = {
  light: css.slice(0, media),
  dark: css.slice(media, forcedAt),
  forced: css.slice(forcedAt),
};

it('theme.css holds every light value', () => {
  for (const [token, value] of Object.entries(theme.light)) {
    expect(blocks.light, token).toContain(`--${token}: ${value.toLowerCase()};`);
  }
});

it.each(['dark', 'forced'] as const)('theme.css holds every %s value', (name) => {
  for (const [token, value] of Object.entries(theme.dark)) {
    expect(blocks[name], token).toContain(`--${token}: ${value.toLowerCase()};`);
  }
});

it('theme.css holds every light shape value', () => {
  for (const [token, value] of Object.entries(shape.light)) {
    expect(blocks.light, token).toContain(`--${token}: ${value};`);
  }
});

it.each(['dark', 'forced'] as const)('theme.css holds every %s shape value', (name) => {
  for (const [token, value] of Object.entries(shape.dark)) {
    expect(blocks[name], token).toContain(`--${token}: ${value};`);
  }
});

it('the forced block holds color-scheme: dark', () => {
  expect(blocks.forced).toContain('color-scheme: dark;');
});

it('the plain bar takes the colours of the page (step U29)', () => {
  const plain = css.slice(css.indexOf(":root[data-nav='plain']"));
  for (const line of [
    '--nav-bg: var(--surface);',
    '--nav-text: var(--muted);',
    '--nav-text-active: var(--text);',
    '--nav-pill: var(--surface-2);',
    '--on-nav-pill: var(--primary);',
  ]) {
    expect(plain).toContain(line);
  }
});

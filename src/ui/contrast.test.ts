// Tests the contrast of all colour pairs in both modes against WCAG AA (ARCHITECTURE.md §8).
import { describe, expect, it } from 'vitest';
import { contrastRatio, luminance } from './contrast.ts';
import { theme, type ThemeToken } from './theme.ts';

it('measures black on white as 21', () => {
  expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
  expect(contrastRatio('#777777', '#777777')).toBe(1);
});

it('refuses a value that is no colour', () => {
  expect(() => contrastRatio('red', '#FFFFFF')).toThrow(RangeError);
});

const pairs: readonly (readonly [ThemeToken, ThemeToken, number])[] = [
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['muted', 'bg', 4.5],
  ['muted', 'surface', 4.5],
  // Tonal surface of secondary buttons and the segment track (step U1).
  ['text', 'surface-2', 4.5],
  ['muted', 'surface-2', 4.5],
  ['danger', 'bg', 4.5],
  ['danger', 'surface', 4.5],
  ['on-primary', 'primary', 4.5],
  ['on-accent', 'accent', 4.5],
  ['on-soon', 'soon', 4.5],
  ['border', 'bg', 3],
  ['border', 'surface', 3],
  ['accent', 'bg', 3],
  ['accent', 'surface', 3],
  ['on-sage', 'sage', 4.5],
  ['sage-text', 'bg', 4.5],
  ['sage-text', 'surface', 4.5],
  ['primary', 'bg', 3],
  ['chart-1', 'bg', 3],
  ['chart-1', 'surface', 3],
  // Numbers in the tinted table cells: `text` on levels 0–2, `on-primary` on levels 3–4.
  ['text', 'chart-heat-0', 4.5],
  ['text', 'chart-heat-1', 4.5],
  ['text', 'chart-heat-2', 4.5],
  ['on-primary', 'chart-heat-3', 4.5],
  ['on-primary', 'chart-heat-4', 4.5],
  // Tips on buttons (step U8).
  ['tip-text', 'tip-bg', 4.5],
  // Bar of the Backschaft (step U10).
  ['nav-text', 'nav-bg', 4.5],
  ['nav-text-active', 'nav-bg', 4.5],
  ['on-nav-pill', 'nav-pill', 4.5],
  ['nav-pill', 'nav-bg', 3],
  // Plain bar of the Backschaft: the pill and its icon (step U29).
  ['primary', 'surface-2', 4.5],
];

describe.each(['light', 'dark'] as const)('%s mode', (mode) => {
  it.each(pairs)('%s on %s reaches %d', (front, back, minimum) => {
    const palette = theme[mode];
    expect(contrastRatio(palette[front], palette[back])).toBeGreaterThanOrEqual(minimum);
  });
});

describe.each(['light', 'dark'] as const)('heat levels in %s mode', (mode) => {
  const levels = (['0', '1', '2', '3', '4'] as const).map(
    (level) => theme[mode][`chart-heat-${level}`],
  );

  it('keeps the strongest level 3:1 apart from the empty one', () => {
    expect(contrastRatio(levels[4] ?? '', levels[0] ?? '')).toBeGreaterThanOrEqual(3);
  });

  it('keeps neighbouring levels at least 0.05 apart in luminance', () => {
    for (let index = 1; index < levels.length; index += 1) {
      const gap = Math.abs(luminance(levels[index] ?? '') - luminance(levels[index - 1] ?? ''));
      expect(gap, `level ${String(index)}`).toBeGreaterThanOrEqual(0.05);
    }
  });
});

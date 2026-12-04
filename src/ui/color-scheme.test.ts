// Tests for the colour choice: reading a stored value and the plan for each choice (step U11).
import { expect, it } from 'vitest';
import { colorPlan, parseColorChoice } from './color-scheme.ts';

it.each([
  ['dark', 'dark'],
  ['light', 'light'],
  ['auto', 'auto'],
  [null, 'auto'],
  [undefined, 'auto'],
  ['blau', 'auto'],
] as const)('parseColorChoice(%s) is %s', (value, expected) => {
  expect(parseColorChoice(value)).toBe(expected);
});

it('colorPlan follows the device for auto', () => {
  expect(colorPlan('auto')).toEqual({
    theme: undefined,
    lightMeta: '#2E6B4E',
    darkMeta: '#1A3A2B',
  });
});

it('colorPlan forces light', () => {
  expect(colorPlan('light')).toEqual({ theme: 'light', lightMeta: '#2E6B4E', darkMeta: '#2E6B4E' });
});

it('colorPlan forces dark', () => {
  expect(colorPlan('dark')).toEqual({ theme: 'dark', lightMeta: '#1A3A2B', darkMeta: '#1A3A2B' });
});

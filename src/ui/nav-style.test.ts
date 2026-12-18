// Tests of the pure part of the bottom bar choice (step U29); reading and applying are covered by the browser test.
import { expect, it } from 'vitest';
import { NAV_STYLES, parseNavStyle } from './nav-style.ts';

it('parses plain and treats everything else as strong', () => {
  expect(parseNavStyle('plain')).toBe('plain');
  for (const value of ['strong', null, undefined, 'xyz']) {
    expect(parseNavStyle(value)).toBe('strong');
  }
});

it('lists strong first', () => {
  expect(NAV_STYLES).toEqual(['strong', 'plain']);
});

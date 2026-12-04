// Tests for the "more below" hint rule (step U13).
import { expect, it } from 'vitest';
import { showMoreBelow } from './more-below.ts';

it('shows while the target lies below the visible area', () => {
  expect(showMoreBelow({ isIntersecting: false, top: 900 })).toBe(true);
});

it('hides while the target is in view', () => {
  expect(showMoreBelow({ isIntersecting: true, top: 500 })).toBe(false);
});

it('hides once the target is already above the visible area', () => {
  expect(showMoreBelow({ isIntersecting: false, top: -300 })).toBe(false);
});

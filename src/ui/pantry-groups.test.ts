// Tests for which pantry locations are open and how a toggle is kept (step U12).
import { describe, expect, it } from 'vitest';
import { isGroupOpen, toggleClosed } from './pantry-groups.ts';

describe('isGroupOpen', () => {
  it('is closed when listed and the search is empty', () => {
    expect(isGroupOpen('keller', ['keller'], '')).toBe(false);
    expect(isGroupOpen('keller', ['keller'], '  ')).toBe(false);
  });

  it('is open for a search, even when listed', () => {
    expect(isGroupOpen('keller', ['keller'], 'mehl')).toBe(true);
  });

  it('is open when not listed', () => {
    expect(isGroupOpen('kueche', ['keller'], '')).toBe(true);
  });

  it('treats the location without a name like any other id', () => {
    expect(isGroupOpen('', [''], '')).toBe(false);
    expect(isGroupOpen('', [], '')).toBe(true);
  });
});

describe('toggleClosed', () => {
  it('adds a closed location', () => {
    expect(toggleClosed([], 'keller', false)).toEqual(['keller']);
  });

  it('removes an opened location', () => {
    expect(toggleClosed(['keller'], 'keller', true)).toEqual([]);
  });

  it('stays sorted without duplicates and does not change its input', () => {
    const closed = ['keller'];
    expect(toggleClosed(closed, 'bad', false)).toEqual(['bad', 'keller']);
    expect(toggleClosed(['keller'], 'keller', false)).toEqual(['keller']);
    expect(closed).toEqual(['keller']);
  });

  it('keeps the location without a name', () => {
    expect(toggleClosed([], '', false)).toEqual(['']);
  });
});

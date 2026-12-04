// Tests the order of suggestions: fixed seed per place, ties by seed, blocks out or last, hard blocks always out (P9, ADR-018).
import { describe, expect, it } from 'vitest';
import { rankRecipes, seedOf } from './rank.ts';
import type { Score } from './types.ts';

/** `seedOf('2026-11-24', 'abend')`, held fixed. */
const SEED = 3521650014;

const score = (recipeId: string, points: number, blocks: Score['blocks'] = []): Score => ({
  recipeId,
  points,
  reasons: [],
  blocks,
  blockParams: {},
});

describe('seedOf', () => {
  it('is the same number on every run', () => {
    expect(seedOf('2026-11-24', 'abend')).toBe(SEED);
    expect(seedOf('2026-11-25', 'abend')).not.toBe(SEED);
  });
});

describe('rankRecipes', () => {
  it('orders by points, ties the same way on every call', () => {
    const tied = [score('c', 10), score('a', 10), score('b', 10), score('d', 20)];
    const first = rankRecipes(tied, 'auto', 1).map((s) => s.recipeId);
    const second = rankRecipes([...tied].reverse(), 'auto', 1).map((s) => s.recipeId);
    expect(first[0]).toBe('d');
    expect(second).toEqual(first);
    expect([...first].sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('leaves out blocked recipes when Smutje plans and puts them last by hand', () => {
    const scores = [score('a', 50, ['veto']), score('b', 5), score('c', 30, ['too-long'])];
    expect(rankRecipes(scores, 'auto', 1).map((s) => s.recipeId)).toEqual(['b']);
    expect(rankRecipes(scores, 'manual', 1).map((s) => s.recipeId)).toEqual(['b', 'a', 'c']);
  });

  it('never shows a recipe against a diet or an intolerance', () => {
    const scores = [score('a', 50, ['diet']), score('b', 40, ['intolerance', 'veto'])];
    expect(rankRecipes(scores, 'auto', 1)).toEqual([]);
    expect(rankRecipes(scores, 'manual', 1)).toEqual([]);
  });
});

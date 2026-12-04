// Tests for list and detail side by side in the Zentrale (step U4).
import { describe, expect, it } from 'vitest';
import type { Route } from './router.ts';
import { splitOf, SPLIT_QUERY } from './split-view.ts';

const id = '00000000-0000-4000-8000-000000000001';

describe('splitOf', () => {
  it.each([
    [{ name: 'recipes' }, 'recipes'],
    [{ name: 'recipes-review' }, 'recipes'],
    [{ name: 'foods' }, 'foods'],
    [{ name: 'products' }, 'products'],
    [{ name: 'household' }, 'household'],
  ] as const)('shows the list of %o with nothing chosen', (route, list) => {
    expect(splitOf(route, 'zentrale', true)).toEqual({ list, detail: undefined });
  });

  it.each([
    [{ name: 'recipe', id }, 'recipes'],
    [{ name: 'recipe', id, persons: 3 }, 'recipes'],
    [{ name: 'recipe-edit', id }, 'recipes'],
    [{ name: 'recipe-new' }, 'recipes'],
    [{ name: 'recipe-import' }, 'recipes'],
    [{ name: 'food', id: 'spargel' }, 'foods'],
    [{ name: 'food-edit', id: 'spargel' }, 'foods'],
    [{ name: 'food-new' }, 'foods'],
    [{ name: 'product', id }, 'products'],
    [{ name: 'product-edit', id }, 'products'],
    [{ name: 'product-new' }, 'products'],
    [{ name: 'household-item', id }, 'household'],
    [{ name: 'household-edit', id }, 'household'],
    [{ name: 'household-new' }, 'household'],
  ] as const)('shows %o on the right of its list', (route: Route, list) => {
    expect(splitOf(route, 'zentrale', true)).toEqual({ list, detail: route });
  });

  it.each([
    { name: 'today' },
    { name: 'plan' },
    { name: 'pantry' },
    { name: 'pantry-edit', id },
    { name: 'shopping' },
    { name: 'stores' },
    { name: 'store-edit', id },
    { name: 'settings' },
    { name: 'me' },
    { name: 'cook-recipe', id },
  ] as const)('keeps one column for %o', (route: Route) => {
    expect(splitOf(route, 'zentrale', true)).toBeUndefined();
  });

  it('keeps one column in the Backschaft, even when wide', () => {
    expect(splitOf({ name: 'recipes' }, 'backschaft', true)).toBeUndefined();
    expect(splitOf({ name: 'recipe', id }, 'backschaft', true)).toBeUndefined();
  });

  it('keeps one column in a narrow Zentrale', () => {
    expect(splitOf({ name: 'recipes' }, 'zentrale', false)).toBeUndefined();
    expect(splitOf({ name: 'food', id: 'spargel' }, 'zentrale', false)).toBeUndefined();
  });

  it('asks for 1100 px', () => {
    expect(SPLIT_QUERY).toBe('(min-width: 1100px)');
  });
});

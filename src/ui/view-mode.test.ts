// Tests for the choice of view and the menu entries (ADR-044).
import { describe, expect, it } from 'vitest';
import { activeItem, navItems, viewModeOf, WIDE_QUERY } from './view-mode.ts';

describe('viewModeOf', () => {
  it.each([
    [undefined, true, 'zentrale'],
    [undefined, false, 'backschaft'],
    ['auto', true, 'zentrale'],
    ['auto', false, 'backschaft'],
    ['zentrale', false, 'zentrale'],
    ['backschaft', true, 'backschaft'],
  ] as const)('%s with wide=%s gives %s', (choice, wide, mode) => {
    expect(viewModeOf(choice, wide)).toBe(mode);
  });

  it('asks for 700 × 560 px', () => {
    expect(WIDE_QUERY).toBe('(min-width: 700px) and (min-height: 560px)');
  });
});

describe('navItems', () => {
  it('gives the Backschaft five entries with "me" last', () => {
    const { main, bottom } = navItems('backschaft');
    expect(main.map((item) => item.route)).toEqual([
      'today',
      'shopping',
      'recipes',
      'pantry',
      'me',
    ]);
    expect(bottom).toEqual([]);
  });

  it('gives the Zentrale eleven entries and "me" at the bottom', () => {
    const { main, bottom } = navItems('zentrale');
    expect(main.map((item) => item.route)).toEqual([
      'today',
      'plan',
      'recipes',
      'foods',
      'household',
      'products',
      'pantry',
      'shopping',
      'stores',
      'stats',
      'settings',
    ]);
    expect(bottom.map((item) => item.href)).toEqual(['/ich']);
  });
});

describe('activeItem', () => {
  it('puts sub pages into their area', () => {
    expect(activeItem({ name: 'recipe-edit', id: 'x' }, 'zentrale')).toBe('recipes');
    expect(activeItem({ name: 'pantry-stock-in' }, 'zentrale')).toBe('pantry');
    expect(activeItem({ name: 'product-edit', id: 'x' }, 'zentrale')).toBe('products');
    expect(activeItem({ name: 'store-edit', id: 'x' }, 'zentrale')).toBe('stores');
    expect(activeItem({ name: 'household-item', id: 'x' }, 'zentrale')).toBe('household');
    expect(activeItem({ name: 'household-edit', id: 'x' }, 'zentrale')).toBe('household');
    expect(activeItem({ name: 'household-new' }, 'backschaft')).toBe('pantry');
  });

  it('puts settings under "me" only in the Backschaft', () => {
    expect(activeItem({ name: 'settings-household' }, 'backschaft')).toBe('me');
    expect(activeItem({ name: 'settings-household' }, 'zentrale')).toBe('settings');
    expect(activeItem({ name: 'ai-settings' }, 'backschaft')).toBe('me');
    expect(activeItem({ name: 'stats' }, 'backschaft')).toBe('me');
  });

  it('leads plan to today and foods to the pantry in the Backschaft', () => {
    expect(activeItem({ name: 'plan' }, 'backschaft')).toBe('today');
    expect(activeItem({ name: 'food', id: 'milch' }, 'backschaft')).toBe('pantry');
    expect(activeItem({ name: 'settings-me' }, 'zentrale')).toBe('me');
  });
});

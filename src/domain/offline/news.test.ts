// Tests which server changes count as news for a device (ADR-017, ADR-022).
import { describe, expect, it } from 'vitest';
import { summarizeChanges, type ChangeRef } from './news.ts';

const change = (seq: number, tx: number, kind: string, id: string): ChangeRef => ({
  seq,
  tx,
  kind,
  id,
});
const none = { count: 0, ids: [] };
const own = new Set<number>();

describe('summarizeChanges', () => {
  const changes = [
    change(11, 5, 'recipe', 'r1'),
    change(12, 6, 'recipe', 'r1'),
    change(13, 7, 'recipe', 'r2'),
  ];

  it('counts distinct ids in order of first appearance', () => {
    expect(summarizeChanges(changes, own, { recipes: 10 })).toEqual({
      recipes: { count: 2, ids: ['r1', 'r2'] },
      plan: none,
      shopping: none,
      pantry: none,
    });
  });

  it('leaves out the own commands', () => {
    expect(summarizeChanges(changes, new Set([6, 7]), { recipes: 10 }).recipes).toEqual({
      count: 1,
      ids: ['r1'],
    });
  });

  it('does not count a change at or before the copy', () => {
    expect(summarizeChanges([change(10, 4, 'recipe', 'r1')], own, { recipes: 10 }).recipes).toEqual(
      none,
    );
  });

  it('assigns settings and foods to recipes, plan entries to plan', () => {
    const news = summarizeChanges(
      [
        change(11, 1, 'settings', 'household'),
        change(12, 2, 'plan-entry', 'p1'),
        change(13, 3, 'food', 'spargel'),
      ],
      own,
      { recipes: 10, plan: 0 },
    );
    expect(news.recipes).toEqual({ count: 2, ids: ['household', 'spargel'] });
    expect(news.plan).toEqual({ count: 1, ids: ['p1'] });
  });

  it('counts a pantry item under pantry', () => {
    const news = summarizeChanges([change(11, 1, 'pantry-item', 'i1')], own, { pantry: 10 });
    expect(news.pantry).toEqual({ count: 1, ids: ['i1'] });
  });

  it('counts a product under pantry, a purchase nowhere', () => {
    const news = summarizeChanges(
      [change(11, 1, 'product', 'p1'), change(12, 2, 'purchase', 'k1')],
      own,
      { pantry: 10 },
    );
    expect(news.pantry).toEqual({ count: 1, ids: ['p1'] });
  });

  it('counts the shopping list and its events under shopping', () => {
    const news = summarizeChanges(
      [change(11, 1, 'shopping-list', 'l1'), change(12, 2, 'shopping-event', 'e1')],
      own,
      { shopping: 10 },
    );
    expect(news.shopping).toEqual({ count: 2, ids: ['l1', 'e1'] });
  });

  it('ignores an area that was never synced', () => {
    expect(
      summarizeChanges([change(5, 1, 'shopping-event', 's1')], own, { recipes: 0 }).shopping,
    ).toEqual(none);
  });

  it('ignores unknown kinds', () => {
    const news = summarizeChanges([change(5, 1, 'person', 'x')], own, {
      recipes: 0,
      plan: 0,
      shopping: 0,
      pantry: 0,
    });
    expect(news).toEqual({ recipes: none, plan: none, shopping: none, pantry: none });
  });
});

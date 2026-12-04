// Tests the pure helpers for dragging a recipe onto the week plan (step U25).
import { describe, expect, it } from 'vitest';
import type { Recipe } from '../domain/model/schema.ts';
import { dropTarget, recipeHits } from './plan-drop.ts';

const recipe = (id: string, title: string, status: 'review' | 'approved'): Recipe =>
  ({ id, title, status }) as unknown as Recipe;

const recipes = [
  recipe('r1', 'Käsespätzle mit Zwiebeln', 'review'),
  recipe('r2', 'Kaesespaetzle', 'approved'),
  recipe('r3', 'Tomatensuppe', 'approved'),
  recipe('r4', 'Apfelkuchen', 'review'),
];

describe('recipeHits', () => {
  it('needs every word, ignoring case and umlauts', () => {
    expect(recipeHits(recipes, 'KÄSE zwiebeln').map((r) => r.id)).toEqual(['r1']);
  });
  it('puts approved first, then sorts by title', () => {
    expect(recipeHits(recipes, '').map((r) => r.id)).toEqual(['r2', 'r3', 'r4', 'r1']);
  });
  it('honours the limit', () => {
    expect(recipeHits(recipes, '', 2)).toHaveLength(2);
  });
});

describe('dropTarget', () => {
  const el = (attr: string, value: string | undefined) => ({
    closest: () => null,
    getAttribute: (n: string) => (n === attr ? (value ?? null) : null),
  });
  const node = (day: string | undefined, meal: string | undefined) => ({
    closest: (selector: string) =>
      selector === '[data-day]'
        ? day === undefined
          ? null
          : el('data-day', day)
        : meal === undefined
          ? null
          : el('data-meal', meal),
    getAttribute: () => null,
  });
  it('reads day and meal of the nearest cell', () => {
    expect(dropTarget(node('2026-12-03', 'dinner'))).toEqual({
      date: '2026-12-03',
      mealId: 'dinner',
    });
  });
  it('is undefined outside a cell or without an element', () => {
    expect(dropTarget(node('2026-12-03', undefined))).toBeUndefined();
    expect(dropTarget(node(undefined, 'dinner'))).toBeUndefined();
    expect(dropTarget(null)).toBeUndefined();
  });
});

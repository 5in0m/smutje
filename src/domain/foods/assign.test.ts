// Tests the food matching of recipe ingredients on save: sent, stored, rule, ignored (ADR-031).
import { describe, expect, it } from 'vitest';
import type { Ingredient } from '../model/schema.ts';
import { assignFoods } from './assign.ts';
import { foodCatalog } from './catalog.de.ts';
import { buildFoodIndex } from './match.ts';

const index = buildFoodIndex(foodCatalog);
const known = new Set(foodCatalog.map((food) => food.id));
const none = new Set<string>();
const line = (name: string, foodId?: string): Ingredient =>
  foodId === undefined ? { name } : { name, foodId };

describe('assignFoods', () => {
  it('keeps a sent known food, even against the rule', () => {
    expect(assignFoods([line('Möhren', 'spargel')], undefined, index, known, none)).toEqual([
      line('Möhren', 'spargel'),
    ]);
  });

  it('drops a sent unknown food and does not match again', () => {
    expect(assignFoods([line('Möhren', 'mondstein')], undefined, index, known, none)).toEqual([
      line('Möhren'),
    ]);
  });

  it('takes the food of the same normalized name from the stored version', () => {
    const before = [line('Nussöl', 'walnuss')];
    expect(assignFoods([line('nussöl')], before, index, known, none)).toEqual([
      line('nussöl', 'walnuss'),
    ]);
  });

  it('prefers the stored food over the rule', () => {
    const before = [line('Möhren', 'spargel')];
    expect(assignFoods([line('Möhren')], before, index, known, none)).toEqual([
      line('Möhren', 'spargel'),
    ]);
  });

  it('ignores a stored food that no longer exists and falls back to the rule', () => {
    const before = [line('Möhren', 'mondstein')];
    expect(assignFoods([line('Möhren')], before, index, known, none)).toEqual([
      line('Möhren', 'moehre'),
    ]);
  });

  it('matches by rule without a stored version', () => {
    expect(assignFoods([line('2 Möhren')], undefined, index, known, none)).toEqual([
      line('2 Möhren', 'moehre'),
    ]);
  });

  it('ignored beats stored version and rule, but not a sent choice', () => {
    const ignored = new Set(['möhren']);
    const before = [line('Möhren', 'moehre')];
    expect(assignFoods([line('Möhren')], before, index, known, ignored)).toEqual([line('Möhren')]);
    expect(assignFoods([line('Möhren')], undefined, index, known, ignored)).toEqual([
      line('Möhren'),
    ]);
    expect(assignFoods([line('Möhren', 'moehre')], before, index, known, ignored)).toEqual([
      line('Möhren', 'moehre'),
    ]);
  });
});

// Tests the DGE exceptions of the catalog: every key exists, none twice (P30, ADR-051).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from './catalog.de.ts';
import { FOOD_GROUP_DEFAULTS, FOOD_GROUP_LISTS } from './group-defaults.ts';

describe('FOOD_GROUP_DEFAULTS', () => {
  it('names only foods of the catalog', () => {
    const ids = new Set(foodCatalog.map((food) => food.id));
    expect(Object.keys(FOOD_GROUP_DEFAULTS).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('names no food twice', () => {
    const all = Object.values(FOOD_GROUP_LISTS).flat();
    expect(all.filter((id, i) => all.indexOf(id) !== i)).toEqual([]);
  });

  it('has the 274 exceptions of P30 and F19', () => {
    expect(Object.keys(FOOD_GROUP_DEFAULTS)).toHaveLength(274);
  });
});

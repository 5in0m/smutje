// Tests the allergen defaults of part 2: keys exist in the catalog, no group twice, no household article, spot checks (F18, ADR-059).
import { describe, expect, it } from 'vitest';
import { CATALOG_PARTS, foodCatalog } from '../catalog.de.ts';
import { ALLERGEN_CODES } from '../../model/schema.ts';
import { ALLERGENS_TEIL2 } from './teil2.ts';

const PARTS = ['asien', 'amerika', 'europa-orient', 'grundbedarf'];

describe('ALLERGENS_TEIL2', () => {
  it('names only foods of its four catalog parts', () => {
    const ids = new Set<string>();
    for (const part of PARTS) {
      for (const food of CATALOG_PARTS[part] ?? []) ids.add(food.id);
    }
    expect(ids.size).toBeGreaterThan(500);
    expect(Object.keys(ALLERGENS_TEIL2).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('names no household article', () => {
    const household = new Set(foodCatalog.filter((f) => f.household === true).map((f) => f.id));
    expect(Object.keys(ALLERGENS_TEIL2).filter((id) => household.has(id))).toEqual([]);
  });

  it('lists each group once per food and only known groups', () => {
    for (const [id, groups] of Object.entries(ALLERGENS_TEIL2)) {
      expect(groups.length, id).toBeGreaterThan(0);
      expect(new Set(groups).size, id).toBe(groups.length);
      for (const g of groups) expect(ALLERGEN_CODES, id).toContain(g);
    }
  });

  it('keeps the keys sorted', () => {
    const keys = Object.keys(ALLERGENS_TEIL2);
    expect(keys).toEqual([...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  });

  it('marks the cases of the plan', () => {
    const t = ALLERGENS_TEIL2;
    expect(t['sojasauce-hell']).toEqual(expect.arrayContaining(['soja', 'gluten', 'histamin']));
    expect(t['halva']).toContain('sesam');
    expect(t['garnelenpaste']).toContain('krebstiere');
    expect(t['tk-garnelen']).toContain('krebstiere');
    expect(t['ponzu']).toContain('fisch');
    expect(t['austernsauce']).toContain('weichtiere');
  });

  it('marks cheese by age: fresh with lactose, ripened without', () => {
    expect(ALLERGENS_TEIL2['burrata']).toEqual(['milch', 'laktose']);
    expect(ALLERGENS_TEIL2['comte']).toEqual(['milch', 'histamin']);
    expect(ALLERGENS_TEIL2['laktosefreie-milch']).toEqual(['milch']);
    expect(ALLERGENS_TEIL2['ghee']).toEqual(['milch']);
  });
});

// Tests the allergen defaults of part 1: keys are catalog foods of that part, no household article, no group twice (F17, ADR-059).
import { describe, expect, it } from 'vitest';
import { basisFrisch } from '../catalog/basis-frisch.ts';
import { basisKuehl } from '../catalog/basis-kuehl.ts';
import { basisVorrat } from '../catalog/basis-vorrat.ts';
import { snacks } from '../catalog/snacks.ts';
import { foodCatalog } from '../catalog.de.ts';
import { ALLERGENS_TEIL1 } from './teil1.ts';

const part = [...basisFrisch, ...basisKuehl, ...basisVorrat, ...snacks];

describe('ALLERGENS_TEIL1', () => {
  it('names only foods of the catalog parts of F17', () => {
    const ids = new Set(part.map((food) => food.id));
    expect(Object.keys(ALLERGENS_TEIL1).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('names no household article', () => {
    const household = new Set(foodCatalog.filter((f) => f.household === true).map((f) => f.id));
    expect(Object.keys(ALLERGENS_TEIL1).filter((id) => household.has(id))).toEqual([]);
  });

  it('lists every group once per food and at least one group', () => {
    for (const [id, groups] of Object.entries(ALLERGENS_TEIL1)) {
      expect(groups.length, id).toBeGreaterThan(0);
      expect(new Set(groups).size, id).toBe(groups.length);
    }
  });

  it('has the groups the rules give for known foods', () => {
    const has = (id: string) => ALLERGENS_TEIL1[id] ?? [];
    expect(has('mehl')).toContain('gluten');
    expect(has('walnuss')).toContain('schalenfruechte');
    expect(has('milch')).toEqual(expect.arrayContaining(['milch', 'laktose']));
    expect(has('parmesan')).toContain('milch');
    expect(has('parmesan')).not.toContain('laktose');
    expect(has('ei')).toContain('ei');
    expect(has('lachs')).toContain('fisch');
    expect(has('apfel')).toEqual(expect.arrayContaining(['fruktose', 'sorbit', 'birke']));
    expect(has('tomate')).toEqual(expect.arrayContaining(['histamin', 'latex']));
    expect(has('banane')).toContain('latex');
    expect(has('pesto')).toEqual(expect.arrayContaining(['schalenfruechte', 'milch', 'laktose']));
    expect(has('gemuesebruehe')).toContain('sellerie');
    expect(has('kokosnuss')).toEqual([]);
    expect(has('pinienkerne')).toEqual([]);
  });
});

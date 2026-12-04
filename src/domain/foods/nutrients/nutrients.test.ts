// Checks the generated nutrient values against the catalog and basic plausibility, no BLS table needed (M11, ADR-060).
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import type { nutrientsSchema } from '../../model/schema.ts';
import { foodCatalog } from '../catalog.de.ts';
import { BLS_CODES_1 } from './bls-codes-1.ts';
import { BLS_CODES_2 } from './bls-codes-2.ts';
import { nutrientsOf, nutrientsSourceOf } from './index.ts';
import { NUTRIENT_KEYS, type NutrientsPer100g } from './types.ts';
import { NUTRIENTS } from './values.ts';

const catalogIds = new Set(foodCatalog.map((f) => f.id));
const household = new Set(foodCatalog.filter((f) => f.household === true).map((f) => f.id));

describe('NUTRIENTS', () => {
  it('has a catalog id for every key and none for a household article', () => {
    for (const id of Object.keys(NUTRIENTS)) {
      expect(catalogIds.has(id), id).toBe(true);
      expect(household.has(id), id).toBe(false);
    }
  });
  it('has exactly the foods that have a BLS code', () => {
    expect(Object.keys(NUTRIENTS).sort()).toEqual(
      Object.keys({ ...BLS_CODES_1, ...BLS_CODES_2 }).sort(),
    );
  });
  it('has plausible values', () => {
    for (const [id, n] of Object.entries(NUTRIENTS)) {
      for (const key of NUTRIENT_KEYS) expect(n[key], `${id} ${key}`).toBeGreaterThanOrEqual(0);
      expect(n.kcal, id).toBeLessThanOrEqual(900);
      for (const key of NUTRIENT_KEYS.filter((k) => k !== 'kcal')) {
        expect(n[key], `${id} ${key}`).toBeLessThanOrEqual(100);
      }
      expect(n.satFat, id).toBeLessThanOrEqual(n.fat);
      expect(n.sugar, id).toBeLessThanOrEqual(n.carbs + 0.1);
    }
  });
});

describe('nutrientsOf', () => {
  it('returns the values of a catalog food', () => {
    expect(nutrientsOf({ id: 'apfel' })?.kcal).toBe(58);
  });
  it('returns undefined for a household article', () => {
    expect(nutrientsOf({ id: 'apfel', household: true })).toBeUndefined();
  });
  it('returns undefined for an own food', () => {
    expect(nutrientsOf({ id: 'eigenes-lebensmittel-des-haushalts' })).toBeUndefined();
  });
});

const own: NutrientsPer100g = {
  kcal: 25,
  protein: 1.7,
  fat: 0.1,
  satFat: 0,
  carbs: 3.7,
  sugar: 2.6,
  fiber: 1.5,
  salt: 0.1,
};

describe('own nutrients (M16)', () => {
  it('has the same keys and types as the schema', () => {
    type Schema = z.infer<typeof nutrientsSchema>;
    const fromSchema: Schema = own satisfies NutrientsPer100g;
    const fromType: NutrientsPer100g = fromSchema satisfies Schema;
    expect(fromType).toEqual(own);
  });
  it('takes the own values of an own food', () => {
    const food = { id: 'kohlrabi-eigen', nutrients: own };
    expect(nutrientsOf(food)).toEqual(own);
    expect(nutrientsSourceOf(food)).toBe('own');
  });
  it('lets own values win over the BLS of a catalog food', () => {
    const food = { id: 'apfel', nutrients: own };
    expect(nutrientsOf(food)).toEqual(own);
    expect(nutrientsSourceOf(food)).toBe('own');
  });
  it('names the BLS as source without own values', () => {
    expect(nutrientsSourceOf({ id: 'apfel' })).toBe('bls');
  });
  it('has no source for an own food without values', () => {
    expect(nutrientsSourceOf({ id: 'eigenes-lebensmittel-des-haushalts' })).toBeUndefined();
  });
  it('ignores values of a household article', () => {
    const food = { id: 'apfel', household: true as const, nutrients: own };
    expect(nutrientsOf(food)).toBeUndefined();
    expect(nutrientsSourceOf(food)).toBeUndefined();
  });
});

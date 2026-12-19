// Tests the store editor functions: moving aisles, searching foods, the chosen foods (ADR-014).
import { describe, expect, it } from 'vitest';
import type { Food, Product } from '../domain/model/schema.ts';
import {
  chosenFoods,
  chosenProducts,
  foodMatches,
  moveAisle,
  productLabel,
  productMatches,
  storeFindings,
} from './store-form.ts';

const food = (id: string, name: string, synonyms: string[] = []): Food => ({
  id,
  name,
  synonyms,
  aisle: 'obst',
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
});
const foods = [food('birne', 'Birne'), food('apfel', 'Apfel', ['äpfel']), food('ananas', 'Ananas')];

describe('moveAisle', () => {
  it('swaps with the neighbour and stays at the edge', () => {
    expect(moveAisle(['obst', 'gemuese', 'eier'], 1, -1)).toEqual(['gemuese', 'obst', 'eier']);
    expect(moveAisle(['obst', 'gemuese', 'eier'], 1, 1)).toEqual(['obst', 'eier', 'gemuese']);
    expect(moveAisle(['obst', 'gemuese'], 0, -1)).toEqual(['obst', 'gemuese']);
    expect(moveAisle(['obst', 'gemuese'], 1, 1)).toEqual(['obst', 'gemuese']);
  });
});

describe('foodMatches', () => {
  it('finds by name or spelling, without the chosen ones, by name', () => {
    expect(foodMatches(foods, 'a', []).map((f) => f.id)).toEqual(['ananas', 'apfel']);
    expect(foodMatches(foods, 'ÄPF', []).map((f) => f.id)).toEqual(['apfel']);
    expect(foodMatches(foods, 'a', ['apfel']).map((f) => f.id)).toEqual(['ananas']);
  });

  it('finds nothing for an empty query and keeps to the limit', () => {
    expect(foodMatches(foods, '  ', [])).toEqual([]);
    expect(foodMatches(foods, 'n', [], 1).map((f) => f.id)).toEqual(['ananas']);
  });
});

describe('chosenFoods', () => {
  it('names the chosen foods by name, unknown ids at the end', () => {
    expect(chosenFoods(foods, ['birne', 'weg', 'apfel'])).toEqual([
      { id: 'apfel', name: 'Apfel' },
      { id: 'birne', name: 'Birne' },
      { id: 'weg', name: 'weg' },
    ]);
  });
});

const product = (id: string, name: string, pack?: Product['pack']): Product => ({
  id,
  name,
  eans: [],
  prices: [],
  ...(pack === undefined ? {} : { pack }),
});
const products = [
  product('p1', 'Spaghetti', { amount: 500, unit: 'g' }),
  product('p2', 'Spülmittel'),
  product('p3', 'Spaghetti', { amount: 1, unit: 'kg' }),
];

describe('productLabel', () => {
  it('names the fill when there is one', () => {
    expect(productLabel(products[0] as Product)).toBe('Spaghetti, 500 g');
    expect(productLabel(products[1] as Product)).toBe('Spülmittel');
  });
});

describe('productMatches', () => {
  it('finds by name, without the chosen ones, by label', () => {
    expect(productMatches(products, 'SPA', []).map((p) => p.id)).toEqual(['p3', 'p1']);
    expect(productMatches(products, 'spa', ['p3']).map((p) => p.id)).toEqual(['p1']);
  });
  it('finds nothing for an empty query and keeps to the limit', () => {
    expect(productMatches(products, ' ', [])).toEqual([]);
    expect(productMatches(products, 'sp', [], 1)).toHaveLength(1);
    const many = Array.from({ length: 30 }, (_, i) =>
      product(`q${String(i)}`, `Reis ${String(i)}`),
    );
    expect(productMatches(many, 'reis', [])).toHaveLength(20);
  });
});

describe('chosenProducts', () => {
  it('names the chosen products by label, unknown ids at the end', () => {
    expect(chosenProducts(products, ['p2', 'weg', 'p1'])).toEqual([
      { id: 'p1', name: 'Spaghetti, 500 g' },
      { id: 'p2', name: 'Spülmittel' },
      { id: 'weg', name: 'weg' },
    ]);
  });
});

describe('storeFindings', () => {
  it('puts a finding on the name at the name and any other in the general line (Q7)', () => {
    const texts = storeFindings([
      { level: 'error', path: 'name', code: 'too_small' },
      { level: 'error', path: 'foodIds.0', code: 'unknown-food' },
    ]);
    expect(texts.name).toBe('Bitte ausfüllen.');
    expect(texts.general).toBeTruthy();
  });
  it('joins two findings of one field once and gives nothing for none', () => {
    const same = { level: 'error', path: 'name', code: 'too_small' } as const;
    expect(storeFindings([same, same])).toEqual({ name: 'Bitte ausfüllen.' });
    expect(storeFindings([])).toEqual({});
  });
});

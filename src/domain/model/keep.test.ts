// Tests what runs short with a minimum stock, over all locations, closed packs only for pack units (V10, ADR-053).
import { describe, expect, it } from 'vitest';
import { keepHave, shortOfKeep } from './keep.ts';
import type { Food, KeepStock, PantryItem, Product } from './schema.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const food = (foodId: string, name: string, keep?: KeepStock): Food => ({
  id: foodId,
  name,
  synonyms: [],
  aisle: 'trockenware',
  season: [],
  available: [1],
  diet: 'vegan',
  ...(keep === undefined ? {} : { keep }),
});
let next = 100;
const item = (extra: Partial<PantryItem>): PantryItem => ({
  id: id((next += 1)),
  name: 'Zutat',
  locationId: 'kuehlschrank',
  ...extra,
});
const milkProduct: Product = {
  id: id(1),
  name: 'Vollmilch 1 l',
  foodId: 'milch',
  eans: [],
  pack: { amount: 1000, unit: 'ml' },
  packUnit: 'packung',
  prices: [],
};
const milk = food('milch', 'Milch', { min: 2, unit: 'packung' });
const milkItem = (amount: number, locationId = 'kuehlschrank'): PantryItem =>
  item({
    name: 'Milch',
    foodId: 'milch',
    productId: milkProduct.id,
    amount,
    unit: 'ml',
    locationId,
  });
const butter = food('butter', 'Butter', { min: 500, unit: 'g' });
const butterItem = (amount: number, locationId: string): PantryItem =>
  item({ name: 'Butter', foodId: 'butter', amount, unit: 'g', locationId });
const salt = food('salz', 'Salz', {});
const short = (foods: Food[], pantry: PantryItem[], products: Product[] = [milkProduct]) =>
  shortOfKeep({ foods, pantry, products });

describe('shortOfKeep', () => {
  it('counts an opened pack of milk as nothing: 600 ml → have 0, 2 packs missing', () => {
    expect(short([milk], [milkItem(600)])).toEqual([
      { food: milk, have: 0, missing: { amount: 2, unit: 'packung' } },
    ]);
  });

  it('counts closed packs only: 1600 ml → have 1, 1 pack missing', () => {
    expect(short([milk], [milkItem(1600)])).toEqual([
      { food: milk, have: 1, missing: { amount: 1, unit: 'packung' } },
    ]);
  });

  it('counts every location, the freezer too: 2000 ml + 1000 ml → not short', () => {
    expect(short([milk], [milkItem(2000), milkItem(1000, 'tiefkuehler')])).toEqual([]);
  });

  it('adds mass over locations: 250 g fridge + 250 g freezer → not short', () => {
    const pantry = [butterItem(250, 'kuehlschrank'), butterItem(250, 'tiefkuehler')];
    expect(short([butter], pantry)).toEqual([]);
  });

  it('names the missing mass: only 250 g → 250 g missing', () => {
    expect(short([butter], [butterItem(250, 'kuehlschrank')])).toEqual([
      { food: butter, have: 250, missing: { amount: 250, unit: 'g' } },
    ]);
  });

  it('converts within the family: 0.4 kg counts as 400 g', () => {
    const pantry = [item({ foodId: 'butter', amount: 0.4, unit: 'kg' })];
    expect(short([butter], pantry)[0]?.missing).toEqual({ amount: 100, unit: 'g' });
  });

  it('finds salt without a minimum short when no item is there', () => {
    expect(short([salt], [])).toEqual([{ food: salt, have: 0 }]);
  });

  it('finds salt without a minimum not short with an item without amount', () => {
    expect(short([salt], [item({ name: 'Salz', foodId: 'salz' })])).toEqual([]);
  });

  it('finds a household article without item short: 1 flasche missing', () => {
    const soap = {
      ...food('spuelmittel', 'Spülmittel', { min: 1, unit: 'flasche' }),
      household: true as const,
    };
    expect(short([soap], [])).toEqual([
      { food: soap, have: 0, missing: { amount: 1, unit: 'flasche' } },
    ]);
  });

  it('never counts a leftover', () => {
    const lentils = food('linsen', 'Linsen', {});
    const leftover = item({
      name: 'Rest von Linsensuppe',
      foodId: 'linsen',
      leftover: { recipeId: id(9), portions: 2 },
    });
    expect(short([lentils], [leftover])).toEqual([{ food: lentils, have: 0 }]);
  });

  it('counts an item in exactly the pack unit without product, rounded down', () => {
    const eggs = food('eier', 'Eier', { min: 6, unit: 'stueck' });
    const pantry = [item({ foodId: 'eier', amount: 4.5, unit: 'stueck' })];
    expect(short([eggs], pantry)).toEqual([
      { food: eggs, have: 4, missing: { amount: 2, unit: 'stueck' } },
    ]);
  });

  it('counts a product without fill in its count unit', () => {
    const tins = food('tomaten-dose', 'Dosentomaten', { min: 3, unit: 'dose' });
    const tin: Product = { ...milkProduct, id: id(2), foodId: 'tomaten-dose', packUnit: 'dose' };
    delete tin.pack;
    const pantry = [item({ foodId: 'tomaten-dose', productId: tin.id, amount: 3, unit: 'dose' })];
    expect(short([tins], pantry, [tin])).toEqual([]);
  });

  it('leaves foods without keep out and sorts by name', () => {
    const plain = food('apfel', 'Apfel');
    const anise = food('anis', 'Anis', {});
    expect(short([salt, plain, anise], []).map((s) => s.food.id)).toEqual(['anis', 'salz']);
  });
});

describe('keepHave over the measures of a food (K8)', () => {
  const onions = [item({ foodId: 'zwiebel', amount: 500, unit: 'g' })];

  it('counts 500 g of onions as 6.25 pieces with 80 g per piece: not short', () => {
    expect(keepHave('stueck', onions, new Map(), { gPerUnit: { stueck: 80 } })).toBeCloseTo(6.25);
  });

  it('counts 0 without a measure: still short', () => {
    expect(keepHave('stueck', onions, new Map(), {})).toBe(0);
    const plain = food('unbekannt', 'Unbekannt', { min: 2, unit: 'stueck' });
    const rest = [item({ foodId: 'unbekannt', amount: 500, unit: 'g' })];
    expect(short([plain], rest, [])).toEqual([
      { food: plain, have: 0, missing: { amount: 2, unit: 'stueck' } },
    ]);
  });
});

describe('shortOfKeep with a count without unit (K12, ADR-073)', () => {
  it('is not short: minimum 2 stueck onions, 3 onions without unit', () => {
    const onions = food('zwiebel', 'Zwiebel', { min: 2, unit: 'stueck' });
    const stock = item({ name: 'Zwiebel', foodId: 'zwiebel', amount: 3 });
    expect(short([onions], [stock], [])).toEqual([]);
  });
});

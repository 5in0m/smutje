// Tests the food catalog for validity, coverage, availability and the required entries (ADR-009, ADR-022).
import { describe, expect, it } from 'vitest';
import { AISLES, foodSchema } from '../model/schema.ts';
import type { Food } from '../model/schema.ts';
import { demoRecipes } from '../model/demo.ts';
import { CATALOG_PARTS, foodCatalog } from './catalog.de.ts';
import { previousDefaults } from './catalog/previous.ts';
import { haushalt } from './catalog/haushalt.ts';
import { buildFoodIndex, matchFood } from './match.ts';

type Required = Pick<Food, 'id' | 'aisle' | 'season' | 'diet'>;
const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const required: Required[] = [
  { id: 'zwiebel', aisle: 'gemuese', season: range(7, 10), diet: 'vegan' },
  { id: 'fruehlingszwiebel', aisle: 'gemuese', season: range(5, 9), diet: 'vegan' },
  { id: 'knoblauch', aisle: 'gemuese', season: range(7, 9), diet: 'vegan' },
  { id: 'kartoffel', aisle: 'gemuese', season: range(6, 10), diet: 'vegan' },
  { id: 'moehre', aisle: 'gemuese', season: range(6, 11), diet: 'vegan' },
  { id: 'tomate', aisle: 'gemuese', season: range(7, 10), diet: 'vegan' },
  { id: 'gurke', aisle: 'gemuese', season: range(6, 9), diet: 'vegan' },
  { id: 'zucchini', aisle: 'gemuese', season: range(6, 9), diet: 'vegan' },
  { id: 'paprika', aisle: 'gemuese', season: range(7, 10), diet: 'vegan' },
  { id: 'kuerbis', aisle: 'gemuese', season: range(8, 11), diet: 'vegan' },
  { id: 'gruenkohl', aisle: 'gemuese', season: [1, 2, 11, 12], diet: 'vegan' },
  { id: 'spargel', aisle: 'gemuese', season: range(4, 6), diet: 'vegan' },
  { id: 'lauch', aisle: 'gemuese', season: [1, 2, 3, 9, 10, 11, 12], diet: 'vegan' },
  { id: 'spinat', aisle: 'gemuese', season: [3, 4, 5, 9, 10, 11], diet: 'vegan' },
  { id: 'champignon', aisle: 'gemuese', season: [], diet: 'vegan' },
  { id: 'erdbeere', aisle: 'obst', season: range(5, 7), diet: 'vegan' },
  { id: 'apfel', aisle: 'obst', season: range(8, 11), diet: 'vegan' },
  { id: 'rhabarber', aisle: 'obst', season: range(4, 6), diet: 'vegan' },
  { id: 'ananas', aisle: 'obst', season: [], diet: 'vegan' },
  { id: 'petersilie', aisle: 'kraeuter', season: range(5, 10), diet: 'vegan' },
  { id: 'basilikum', aisle: 'kraeuter', season: range(6, 9), diet: 'vegan' },
  { id: 'mehl', aisle: 'backzutaten', season: [], diet: 'vegan' },
  { id: 'zucker', aisle: 'backzutaten', season: [], diet: 'vegan' },
  { id: 'salz', aisle: 'gewuerze', season: [], diet: 'vegan' },
  { id: 'pfeffer', aisle: 'gewuerze', season: [], diet: 'vegan' },
  { id: 'olivenoel', aisle: 'oele-saucen', season: [], diet: 'vegan' },
  { id: 'gemuesebruehe', aisle: 'konserven', season: [], diet: 'vegan' },
  { id: 'tomaten-gehackt', aisle: 'konserven', season: [], diet: 'vegan' },
  { id: 'linsen', aisle: 'trockenware', season: [], diet: 'vegan' },
  { id: 'reis', aisle: 'trockenware', season: [], diet: 'vegan' },
  { id: 'nudeln', aisle: 'trockenware', season: [], diet: 'vegan' },
  { id: 'butter', aisle: 'kuehlregal', season: [], diet: 'vegetarian' },
  { id: 'milch', aisle: 'kuehlregal', season: [], diet: 'vegetarian' },
  { id: 'kaese', aisle: 'kuehlregal', season: [], diet: 'vegetarian' },
  { id: 'feta', aisle: 'kuehlregal', season: [], diet: 'vegetarian' },
  { id: 'ei', aisle: 'eier', season: [], diet: 'vegetarian' },
  { id: 'hackfleisch', aisle: 'fleisch', season: [], diet: 'meat' },
  { id: 'haehnchenbrust', aisle: 'fleisch', season: [], diet: 'meat' },
  { id: 'lachs', aisle: 'fisch', season: [], diet: 'fish' },
  { id: 'tiefkuehlerbsen', aisle: 'tiefkuehl', season: [], diet: 'vegan' },
  { id: 'brot', aisle: 'backwaren', season: [], diet: 'vegan' },
  { id: 'schokolade', aisle: 'suesses', season: [], diet: 'vegetarian' },
  { id: 'mineralwasser', aisle: 'getraenke', season: [], diet: 'vegan' },
  { id: 'backpapier', aisle: 'haushalt', season: [], diet: 'vegan' },
  { id: 'tortellini', aisle: 'kuehlregal', season: [], diet: 'vegetarian' },
  { id: 'aufschnitt', aisle: 'kuehlregal', season: [], diet: 'meat' },
  { id: 'tiefkuehlkraeuter', aisle: 'tiefkuehl', season: [], diet: 'vegan' },
  { id: 'kraeuterbaguette', aisle: 'tiefkuehl', season: [], diet: 'vegetarian' },
  { id: 'tofu', aisle: 'kuehlregal', season: [], diet: 'vegan' },
  { id: 'pizzateig', aisle: 'kuehlregal', season: [], diet: 'vegan' },
  { id: 'gnocchi', aisle: 'kuehlregal', season: [], diet: 'vegetarian' },
  { id: 'hummus', aisle: 'kuehlregal', season: [], diet: 'vegan' },
  { id: 'pesto', aisle: 'kuehlregal', season: [], diet: 'vegetarian' },
  { id: 'pudding', aisle: 'kuehlregal', season: [], diet: 'vegetarian' },
  { id: 'salami', aisle: 'kuehlregal', season: [], diet: 'meat' },
  { id: 'raeucherlachs', aisle: 'kuehlregal', season: [], diet: 'fish' },
];
const seasonalOnly = [
  'stachelbeere',
  'mirabelle',
  'quitte',
  'rhabarber',
  'gruenkohl',
  'spargel',
  'pfifferling',
  'steinpilz',
  'topinambur',
  'baerlauch',
];
const requiredSynonyms: Record<string, string[]> = {
  knoblauch: ['knoblauchzehe', 'knoblauchzehen'],
  moehre: ['möhren', 'karotte', 'karotten'],
  apfel: ['äpfel'],
  olivenoel: ['olivenöl'],
  'tomaten-gehackt': ['dosentomaten', 'gehackte tomaten'],
  nudeln: ['pasta'],
  ei: ['eier'],
};

const householdAisles = new Set<string>(['drogerie', 'haushalt', 'garten']);
// prettier-ignore
const formerNonFoods = ['backpapier', 'alufolie', 'frischhaltefolie', 'kuechenpapier', 'gefrierbeutel', 'muellbeutel', 'spuelmittel', 'spuelmaschinentabs', 'toilettenpapier', 'taschentuecher', 'waschmittel', 'weichspueler', 'spuelschwaemme', 'spueltuecher', 'backfoermchen', 'grillanzuender', 'holzkohle', 'batterien', 'kerzen', 'teelichter', 'servietten', 'streichhoelzer', 'kaffeefilter', 'holzspiesse', 'zahnstocher', 'strohhalme', 'allzweckreiniger', 'glasreiniger', 'entkalker', 'klarspueler', 'spuelmaschinensalz', 'fluessigseife', 'geschirrtuecher', 'mehrzweckbeutel'];

describe('foodCatalog', () => {
  it('has only valid entries', () => {
    for (const food of foodCatalog) expect(foodSchema.safeParse(food).success, food.id).toBe(true);
  });

  it('has 300 to 2000 entries with unique ids', () => {
    expect(foodCatalog.length).toBeGreaterThanOrEqual(300);
    expect(foodCatalog.length).toBeLessThanOrEqual(2000);
    expect(new Set(foodCatalog.map((f) => f.id)).size).toBe(foodCatalog.length);
  });

  it('has at most 220 entries per part', () => {
    for (const [name, part] of Object.entries(CATALOG_PARTS))
      expect(part.length, name).toBeLessThanOrEqual(220);
  });

  it('has valid previous defaults, each with a current default of the same id', () => {
    const ids = new Set(foodCatalog.map((f) => f.id));
    for (const old of previousDefaults) {
      expect(foodSchema.safeParse(old).success, old.id).toBe(true);
      expect(ids.has(old.id), old.id).toBe(true);
    }
  });

  it('has the twelve dried herbs as own foods in "gewuerze" (F15)', () => {
    const dried = [
      'oregano',
      'thymian',
      'majoran',
      'basilikum',
      'petersilie',
      'rosmarin',
      'dill',
      'schnittlauch',
      'salbei',
      'minze',
      'estragon',
      'bohnenkraut',
    ];
    const byId = new Map(foodCatalog.map((f) => [f.id, f]));
    for (const herb of dried) {
      const food = byId.get(`${herb}-getrocknet`);
      expect(food?.aisle, herb).toBe('gewuerze');
    }
  });

  it('matches dried and fresh herb spellings to the right food (F15)', () => {
    const index = buildFoodIndex(foodCatalog);
    expect(matchFood('getrockneter oregano', index)).toBe('oregano-getrocknet');
    expect(matchFood('oregano gerebelt', index)).toBe('oregano-getrocknet');
    expect(matchFood('Oregano', index)).toBe('oregano');
    expect(matchFood('getrockneter thymian', index)).toBe('thymian-getrocknet');
    expect(matchFood('thymian', index)).toBe('thymian');
  });

  it('covers every aisle but the fallback "sonstiges"', () => {
    const used = new Set(foodCatalog.map((f) => f.aisle));
    for (const aisle of AISLES) expect(used.has(aisle), aisle).toBe(aisle !== 'sonstiges');
  });

  it('gives a season only to fruit, vegetables and herbs', () => {
    const seasonal = new Set(['obst', 'gemuese', 'kraeuter']);
    for (const food of foodCatalog) {
      if (!seasonal.has(food.aisle)) expect(food.season, food.id).toEqual([]);
    }
  });

  it('limits the ten seasonal-only foods to their season', () => {
    for (const id of seasonalOnly) {
      const food = foodCatalog.find((f) => f.id === id);
      expect(food, id).toBeDefined();
      expect(food?.available, id).toEqual(food?.season);
    }
  });

  it('keeps every other food available all year', () => {
    const others = foodCatalog.filter((f) => !seasonalOnly.includes(f.id));
    expect(others.length).toBe(foodCatalog.length - 10);
    for (const food of others) expect(food.available, food.id).toHaveLength(12);
  });

  it('does not share the available arrays', () => {
    expect(new Set(foodCatalog.map((f) => f.available)).size).toBe(foodCatalog.length);
  });

  it('has unambiguous keys', () => {
    expect(() => buildFoodIndex(foodCatalog)).not.toThrow();
  });

  it.each(required)('has the required entry $id', (entry) => {
    const food = foodCatalog.find((f) => f.id === entry.id);
    expect(food).toBeDefined();
    expect({ id: food?.id, aisle: food?.aisle, season: food?.season, diet: food?.diet }).toEqual(
      entry,
    );
    for (const synonym of requiredSynonyms[entry.id] ?? [])
      expect(food?.synonyms).toContain(synonym);
  });

  it('lists the former noodle varieties as own foods (F7)', () => {
    const ids = new Set(foodCatalog.map((f) => f.id));
    for (const id of ['spaghetti', 'penne', 'fusilli', 'bandnudeln'])
      expect(ids.has(id), id).toBe(true);
  });

  it('has lentils, durum semolina, peperoni and soup greens as own foods (F19)', () => {
    const aisleOf = new Map(foodCatalog.map((f) => [f.id, f.aisle]));
    expect(aisleOf.get('weisse-linsen')).toBe('trockenware');
    expect(aisleOf.get('gruene-linsen')).toBe('trockenware');
    expect(aisleOf.get('hartweizengriess')).toBe('trockenware');
    expect(aisleOf.get('peperoni')).toBe('gemuese');
    expect(aisleOf.get('suppengruen')).toBe('gemuese');
    const index = buildFoodIndex(foodCatalog);
    expect(matchFood('Hartweizengrieß', index)).toBe('hartweizengriess');
    expect(matchFood('Grieß', index)).toBe('griess');
    expect(matchFood('Peperoni', index)).toBe('peperoni');
    expect(matchFood('Chilischote', index)).toBe('chili');
    expect(matchFood('Suppengrün', index)).toBe('suppengruen');
    expect(matchFood('weiße Linsen', index)).toBe('weisse-linsen');
  });

  it('keeps synonyms lower-case', () => {
    for (const food of foodCatalog) {
      for (const synonym of food.synonyms)
        expect(synonym, food.id).toBe(synonym.toLocaleLowerCase('de-DE'));
    }
  });

  it('knows every food id used by the demo recipes', () => {
    const ids = new Set(foodCatalog.map((f) => f.id));
    for (const recipe of demoRecipes) {
      for (const ingredient of recipe.ingredients) {
        if (ingredient.foodId !== undefined)
          expect(ids.has(ingredient.foodId), ingredient.foodId).toBe(true);
      }
    }
  });

  it('has exactly 100 household articles, only in Drogerie, Haushalt and Garten (D1)', () => {
    const household = foodCatalog.filter((f) => f.household === true);
    expect(household).toHaveLength(100);
    for (const food of household) expect(householdAisles.has(food.aisle), food.id).toBe(true);
    for (const food of foodCatalog.filter((f) => f.household !== true))
      expect(householdAisles.has(food.aisle), food.id).toBe(false);
  });

  it('moves the 34 former non-foods to the household part and keeps their old defaults (D1)', () => {
    const previous = new Set(previousDefaults.map((f) => f.id));
    const moved = new Set(haushalt.map((f) => f.id));
    for (const id of formerNonFoods) {
      expect(previous.has(id), id).toBe(true);
      expect(moved.has(id), id).toBe(true);
    }
  });
});

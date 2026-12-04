// Tests the area views for an external AI on an in-memory database: fields, expiry, range, and that names, prices, products and preferences per person never go out (ADR-036).
import { beforeEach, describe, expect, it } from 'vitest';
import { ALL_AREAS_ON } from '../../domain/assistant/tools.ts';
import { foodCatalog } from '../../domain/foods/catalog.de.ts';
import type { DocumentKind, DocumentStore } from '../../domain/ports.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { createDocumentStore } from '../../storage/sqlite/document-store.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import type { CommandContext } from '../context.ts';
import { getFood, seedFoods } from '../foods.ts';
import { createRecipe } from '../recipes.ts';
import {
  householdForAssistant,
  listFoodsForAssistant,
  pantryForAssistant,
  planForAssistant,
  shoppingForAssistant,
} from './areas.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TODAY = '2026-11-21';
const NAME = 'Testperson';
const PRODUCT = 'Markenbutter von Testperson';
const PERSON_A = id(901);
const PERSON_B = id(902);
const PRODUCT_ID = id(903);
const BUTTER = id(904);
const LEFTOVER = id(905);
const LIST = id(906);

let store: DocumentStore;
let recipeId = '';

function put(kind: DocumentKind, docId: string, data: object): void {
  const result = store.write({ command: 'test.put', by: 'crew', at: '2026-11-19T10:00:00.000Z' }, [
    { type: 'put', kind, id: docId, expectedVersion: null, data },
  ]);
  if (!result.ok) throw new Error(JSON.stringify(result));
}

/** Everything a view sends, as the AI would read it. */
const sent = (value: unknown): string => JSON.stringify(value);

function expectNothingPrivate(value: unknown): void {
  const text = sent(value);
  expect(text).not.toContain(NAME);
  expect(text).not.toContain('249');
  expect(text).not.toContain('price');
  expect(text).not.toContain('Cents');
  expect(text).not.toContain('product');
  expect(text).not.toContain(PRODUCT_ID);
  expect(text).not.toContain('personIds');
  expect(text).not.toContain(PERSON_A);
}

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(5)) });
  let next = 0;
  const ctx: CommandContext = {
    by: 'crew',
    now: '2026-11-19T10:00:00.000Z',
    newId: () => id((next += 1)),
  };
  seedFoods(store, ctx, foodCatalog);
  const created = createRecipe(store, ctx, {
    title: 'Linsentopf',
    basis: { kind: 'person' },
    ingredients: [{ amount: 100, unit: 'g', name: 'Linsen' }],
    steps: ['Kochen.'],
    tags: [],
    source: { kind: 'editor' },
    reviewNotes: [],
  });
  if (!created.ok) throw new Error(created.reason);
  recipeId = created.value.id;

  put('person', PERSON_A, {
    id: PERSON_A,
    name: NAME,
    diet: 'vegetarian',
    dislikes: ['rosenkohl'],
    intolerances: ['haselnuss'],
    favorites: [recipeId],
    avoidGroups: [{ group: 'schalenfruechte', except: ['haselnuss'] }],
    sex: 'm',
    activity: 'high',
  });
  put('person', PERSON_B, {
    id: PERSON_B,
    name: 'Zweite Person',
    diet: 'all',
    dislikes: [],
    intolerances: [],
    favorites: [],
  });
  put('product', PRODUCT_ID, {
    id: PRODUCT_ID,
    name: PRODUCT,
    foodId: 'butter',
    eans: ['4000000000001'],
    prices: [{ at: '2026-11-19T10:00:00.000Z', by: PERSON_A, cents: 249 }],
  });
  put('pantry-item', BUTTER, {
    id: BUTTER,
    name: 'Butter',
    foodId: 'butter',
    amount: 250,
    unit: 'g',
    locationId: 'kuehlschrank',
    bestBefore: '2026-11-23',
    staple: false,
    productId: PRODUCT_ID,
  });
  put('pantry-item', LEFTOVER, {
    id: LEFTOVER,
    name: 'Rest Linsentopf',
    locationId: 'kuehlschrank',
    bestBefore: '2026-12-10',
    staple: false,
    leftover: { recipeId, portions: 2 },
  });
  put('plan-entry', id(907), {
    id: id(907),
    date: '2026-11-22',
    mealId: 'abend',
    recipeId,
    persons: 2,
    cooked: false,
    time: '18:30',
    personIds: [PERSON_A],
    origin: 'auto',
  });
  put('plan-entry', id(908), {
    id: id(908),
    date: '2026-11-23',
    mealId: 'abend',
    text: 'Essen gehen',
    persons: 2,
    cooked: false,
  });
  put('shopping-list', LIST, {
    id: LIST,
    createdAt: '2026-11-20T10:00:00.000Z',
    from: '2026-11-21',
    to: '2026-11-27',
    lines: [
      {
        key: 'food:butter:g',
        name: 'Butter',
        foodId: 'butter',
        amount: 250,
        unit: 'g',
        productId: PRODUCT_ID,
        productName: PRODUCT,
        packs: 1,
        unitPriceCents: 249,
        aisle: 'kuehlregal',
        inPantry: false,
        manual: false,
        recipeIds: [recipeId],
      },
    ],
  });
});

describe('householdForAssistant', () => {
  it('counts persons, diets and intolerances without names', () => {
    const household = householdForAssistant(store, TODAY, ALL_AREAS_ON);
    expect(household.persons).toBe(2);
    expect(household.month).toBe(11);
    expect(household.today).toBe(TODAY);
    expect(household.diet?.diets).toContainEqual({ diet: 'vegetarian', count: 1 });
    expect(household.diet?.avoid).toContainEqual(
      expect.objectContaining({ foodId: 'haselnuss', count: 1 }),
    );
    expect(household.diet?.groups).toEqual([{ group: 'schalenfruechte', count: 1 }]);
    expect(household.meals.map((meal) => meal.id)).toContain('abend');
    expectNothingPrivate(household);
    // Dislikes and favorites stay in Smutje.
    expect(sent(household)).not.toContain('rosenkohl');
    expect(sent(household)).not.toContain(recipeId);
    // Sex and activity stay in Smutje (M13).
    expect(sent(household)).not.toContain('"sex"');
    expect(sent(household)).not.toContain('"activity"');
  });

  it('leaves out the diet when the area is off', () => {
    const household = householdForAssistant(store, TODAY, { ...ALL_AREAS_ON, diet: false });
    expect(household).not.toHaveProperty('diet');
    expect(sent(household)).not.toContain('haselnuss');
  });
});

describe('pantryForAssistant', () => {
  it('marks what expires soon and leftovers, without product or price', () => {
    const pantry = pantryForAssistant(store, TODAY);
    expect(pantry.items.find((item) => item.id === BUTTER)).toEqual({
      id: BUTTER,
      name: 'Butter',
      foodId: 'butter',
      amount: 250,
      unit: 'g',
      location: 'Kühlschrank',
      bestBefore: '2026-11-23',
      daysLeft: 2,
      expiring: true,
      leftoverPortions: null,
    });
    expect(pantry.items.find((item) => item.id === LEFTOVER)).toMatchObject({
      expiring: false,
      leftoverPortions: 2,
    });
    expectNothingPrivate(pantry);
    expect(sent(pantry)).not.toContain('staple');
  });
});

describe('planForAssistant', () => {
  it('shows title or text and never who eats', () => {
    const plan = planForAssistant(store, {}, TODAY);
    if (plan === 'range') throw new Error('range');
    expect(plan.from).toBe(TODAY);
    expect(plan.to).toBe('2026-12-04');
    expect(plan.entries).toEqual([
      {
        id: id(907),
        date: '2026-11-22',
        mealId: 'abend',
        recipeId,
        title: 'Linsentopf',
        persons: 2,
        time: '18:30',
        cooked: false,
        leftover: false,
        origin: 'auto',
      },
      expect.objectContaining({ title: 'Essen gehen', recipeId: null, origin: 'manual' }),
    ]);
    expectNothingPrivate(plan);
  });

  it('takes 41 and 42 days, refuses 43 and an end before the start', () => {
    expect(planForAssistant(store, { from: TODAY, to: '2026-12-31' }, TODAY)).not.toBe('range');
    expect(planForAssistant(store, { from: TODAY, to: '2027-01-01' }, TODAY)).not.toBe('range');
    expect(planForAssistant(store, { from: TODAY, to: '2027-01-02' }, TODAY)).toBe('range');
    expect(planForAssistant(store, { from: TODAY, to: '2026-11-20' }, TODAY)).toBe('range');
  });
});

describe('shoppingForAssistant', () => {
  it('lists lines with status, without product, pack or price', () => {
    expect(shoppingForAssistant(store)).toEqual({
      from: '2026-11-21',
      to: '2026-11-27',
      lines: [{ name: 'Butter', amount: 250, unit: 'g', aisle: 'kuehlregal', status: 'planned' }],
    });
    expectNothingPrivate(shoppingForAssistant(store));
  });

  it('answers without a list with no lines', () => {
    const empty = openDatabase(':memory:');
    migrate(empty, migrations);
    const bare = createDocumentStore(empty, {
      cipher: createDataCipher(new Uint8Array(32).fill(5)),
    });
    expect(shoppingForAssistant(bare)).toEqual({ from: null, to: null, lines: [] });
  });
});

describe('listFoodsForAssistant', () => {
  it('finds by name with season and availability on the given days', () => {
    const { foods } = listFoodsForAssistant(
      store,
      { query: 'spargel', inSeasonOn: '2026-05-10', availableOn: '2026-05-10' },
      TODAY,
    );
    const spargel = foods.find((food) => food.id === 'spargel');
    expect(spargel).toMatchObject({ inSeason: true, isAvailable: true });
    expect(Object.keys(spargel ?? {}).sort()).toEqual([
      'aisle',
      'available',
      'diet',
      'id',
      'inSeason',
      'isAvailable',
      'name',
      'season',
    ]);
    const november = listFoodsForAssistant(store, { query: 'spargel' }, TODAY);
    expect(november.foods.find((food) => food.id === 'spargel')?.inSeason).toBe(false);
  });

  it('answers 400 foods by default and keeps learned spellings in Smutje', () => {
    const { foods } = listFoodsForAssistant(store, {}, TODAY);
    expect(foods.length).toBe(Math.min(400, foodCatalog.length));
    expect(sent(foods)).not.toContain('synonyms');
    expect(sent(foods)).not.toContain('learned');
    expect(listFoodsForAssistant(store, { limit: 3 }, TODAY).foods).toHaveLength(3);
  });

  it('never sends the minimum stock or the own location (V10, ADR-053)', () => {
    const butter = getFood(store, 'butter');
    if (butter === undefined) throw new Error('butter missing');
    store.write({ command: 'test.put', by: 'crew', at: '2026-11-19T10:00:00.000Z' }, [
      {
        type: 'put',
        kind: 'food',
        id: 'butter',
        expectedVersion: butter.version,
        data: { ...butter.food, keep: { min: 2, unit: 'packung' }, locationId: 'tiefkuehler' },
      },
    ]);
    const foods = sent(listFoodsForAssistant(store, { query: 'butter' }, TODAY));
    const pantry = sent(pantryForAssistant(store, TODAY));
    for (const json of [foods, pantry]) {
      expect(json).not.toContain('keep');
      expect(json).not.toContain('locationId');
      expect(json).not.toContain('tiefkuehler');
    }
  });
});

describe('household articles (P29)', () => {
  const SOAP = 'Testseife';

  beforeEach(() => {
    put('pantry-item', id(910), {
      id: id(910),
      name: SOAP,
      foodId: 'seife',
      locationId: 'vorratsschrank',
      staple: false,
    });
    const line = (name: string, aisle: string, foodId?: string): object => ({
      key: `manual:${name}`,
      name,
      ...(foodId === undefined ? {} : { foodId }),
      aisle,
      inPantry: false,
      manual: true,
      recipeIds: [],
    });
    put('shopping-list', id(911), {
      id: id(911),
      createdAt: '2026-11-21T10:00:00.000Z',
      from: '2026-11-21',
      to: '2026-11-27',
      lines: [
        line(SOAP, 'drogerie', 'seife'),
        line('Testkerze', 'haushalt'),
        line('Testding', 'sonstiges'),
        line('Linsen', 'trockenware', 'linsen'),
      ],
    });
  });

  it('sends no household article in pantry, shopping list or foods', () => {
    expect(sent(pantryForAssistant(store, TODAY))).not.toContain(SOAP);
    const shopping = shoppingForAssistant(store);
    expect(sent(shopping)).not.toContain(SOAP);
    expect(sent(shopping)).not.toContain('Testkerze');
    // A line without food in "sonstiges" cannot be told apart and stays.
    expect(shopping.lines.map((l) => l.name)).toEqual(['Testding', 'Linsen']);
    expect(listFoodsForAssistant(store, { query: 'seife' }, TODAY).foods).toEqual([]);
    const papier = listFoodsForAssistant(store, { query: 'papier' }, TODAY).foods.map((f) => f.id);
    expect(papier).toEqual(['reispapier']);
  });
});

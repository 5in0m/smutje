// Tests the scoring of one recipe with invented foods, people and pantry; the numbers of the table in step M3 (P9, ADR-018).
import { describe, expect, it } from 'vitest';
import type {
  Food,
  PantryItem,
  Person,
  Product,
  Rating,
  Recipe,
  Settings,
} from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import { scoreRecipe } from './score.ts';
import type { ScoreInput } from './types.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const food = (
  foodId: string,
  name: string,
  season: number[],
  available: number[],
  diet: Food['diet'] = 'vegan',
): Food => ({ id: foodId, name, synonyms: [], aisle: 'gemuese', season, available, diet });
const FOODS = new Map(
  [
    food('spinat', 'Spinat', [3, 4, 5, 9, 10], ALL),
    food('nudeln', 'Nudeln', [], ALL),
    food('kuerbis', 'Kürbis', [8, 9, 10, 11], [8, 9, 10, 11, 12]),
    food('zwiebel', 'Zwiebel', [], ALL),
    food('spargel', 'Spargel', [4, 5, 6], [4, 5, 6]),
    food('lachs', 'Lachs', [], ALL, 'fish'),
    food('haselnuss', 'Haselnuss', [], ALL),
    food('testwein', 'Testwein', [], [6]),
    { ...food('safran', 'Safran', [], [6]), aisle: 'gewuerze' as const },
  ].map((f) => [f.id, f]),
);

const P1: Person = {
  id: id(101),
  name: 'Anna',
  diet: 'all',
  dislikes: [],
  intolerances: [],
  favorites: [],
};
const P2: Person = { ...P1, id: id(102), name: 'Ben' };

let next = 0;
const recipe = (
  title: string,
  ingredients: { foodId: string; amount?: number; unit?: 'g' | 'stueck' }[],
  minutes: number | undefined,
  extra: Partial<Recipe> = {},
): Recipe => ({
  id: id(1),
  status: 'approved',
  title,
  basis: { kind: 'person' },
  ingredients: ingredients.map((i) => ({ ...i, name: i.foodId })),
  steps: ['Kochen.'],
  ...(minutes === undefined ? {} : { totalMinutes: minutes }),
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
  ...extra,
});
const item = (foodId: string, extra: Partial<PantryItem> = {}): PantryItem => ({
  id: id(200 + (next += 1)),
  name: foodId,
  foodId,
  locationId: 'kuehlschrank',
  staple: false,
  ...extra,
});
const rating = (person: Person, stars: 1 | 2 | 3): Rating => ({
  id: id(300 + (next += 1)),
  personId: person.id,
  recipeId: id(1),
  stars,
});

const SPINATNUDELN = recipe(
  'Spinatnudeln',
  [
    { foodId: 'spinat', amount: 150, unit: 'g' },
    { foodId: 'nudeln', amount: 100, unit: 'g' },
  ],
  25,
);
const KUERBISSUPPE = recipe(
  'Kürbissuppe',
  [
    { foodId: 'kuerbis', amount: 300, unit: 'g' },
    { foodId: 'zwiebel', amount: 50, unit: 'g' },
  ],
  40,
);

function input(over: Partial<ScoreInput> & { settings?: Settings } = {}): ScoreInput {
  return {
    recipe: KUERBISSUPPE,
    slot: { date: '2026-11-24', mealId: 'abend', personIds: [P1.id, P2.id], persons: 2 },
    mode: 'auto',
    people: [P1, P2],
    ratings: [],
    pantry: [],
    products: [],
    foods: FOODS,
    lastDates: [],
    settings: defaultSettings,
    today: '2026-11-21',
    ...over,
  };
}

const withMinutes = (tuesday: number): Settings => ({
  ...defaultSettings,
  meals: defaultSettings.meals.map((meal) =>
    meal.id === 'abend' ? { ...meal, cookMinutes: [45, tuesday, 45, 45, 45, 90, 90] } : meal,
  ),
});

describe('scoreRecipe', () => {
  it('counts a food that expires on the cooking day and the share in the pantry', () => {
    const pantry = [
      item('spinat', { amount: 300, unit: 'g', bestBefore: '2026-11-24' }),
      item('nudeln', { staple: true }),
    ];
    const score = scoreRecipe(input({ recipe: SPINATNUDELN, pantry }));
    expect(score.points).toBe(50);
    expect(score.reasons).toEqual([
      { code: 'expiring', points: 30, params: { food: 'Spinat' } },
      { code: 'pantry', points: 20, params: { n: 2, m: 2 } },
    ]);
    expect(score.blocks).toEqual([]);
  });

  it('does not count a food that expires before the cooking day', () => {
    const pantry = [
      item('spinat', { amount: 300, unit: 'g', bestBefore: '2026-11-23' }),
      item('nudeln', { staple: true }),
    ];
    expect(scoreRecipe(input({ recipe: SPINATNUDELN, pantry })).points).toBe(20);
  });

  it('gives the season share, stars, favorites and the distance', () => {
    expect(scoreRecipe(input()).points).toBe(15);
    expect(scoreRecipe(input()).reasons).toEqual([
      { code: 'season', points: 15, params: { food: 'Kürbis', n: 1, m: 1 } },
    ]);
    expect(scoreRecipe(input({ ratings: [rating(P1, 3)] })).points).toBe(25);
    const mixed = scoreRecipe(input({ ratings: [rating(P1, 3), rating(P2, 2)] }));
    expect(mixed.points).toBe(25);
    expect(mixed.reasons).toContainEqual({
      code: 'stars',
      points: 10,
      params: { count: 1, of: 2 },
    });
    const fan = { ...P2, favorites: [id(1)] };
    const favored = input({ people: [P1, fan], ratings: [rating(P1, 3)] });
    expect(scoreRecipe(favored).points).toBe(35);
    const soon = scoreRecipe({ ...favored, lastDates: ['2026-11-20'] });
    expect(soon.points).toBe(5);
    expect(soon.reasons).toContainEqual({ code: 'too-soon', points: -30, params: { n: 4 } });
    const both = input({
      people: [P1, fan],
      ratings: [rating(P1, 3), { ...rating(P2, 3), personId: fan.id }],
      lastDates: ['2026-11-20'],
    });
    expect(scoreRecipe(both).points).toBe(45);
  });

  it('takes a person’s own distance over the one by stars', () => {
    const own = { ...rating(P1, 3), minDays: 10 };
    const score = scoreRecipe(input({ people: [P1], ratings: [own], lastDates: ['2026-11-20'] }));
    expect(score.reasons).toContainEqual({ code: 'too-soon', points: -30, params: { n: 4 } });
  });

  it('counts 👍 by the share of the people present, without 👎', () => {
    const both = scoreRecipe(input({ ratings: [rating(P1, 3), rating(P2, 3)] }));
    expect(both.reasons).toContainEqual({ code: 'stars', points: 20, params: { count: 2, of: 2 } });
    const noRating = scoreRecipe(input({ ratings: [rating(P2, 2)] }));
    expect(noRating.reasons.some((r) => r.code === 'stars')).toBe(false);
    const thumbsDown = scoreRecipe(input({ ratings: [rating(P1, 3), rating(P2, 1)] }));
    expect(thumbsDown.reasons).toContainEqual({
      code: 'stars',
      points: 20,
      params: { count: 1, of: 1 },
    });
  });

  it('takes an old 2 like no rating for the distance', () => {
    const score = scoreRecipe(
      input({ people: [P1], ratings: [rating(P1, 2)], lastDates: ['2026-11-20'] }),
    );
    expect(score.reasons).toContainEqual({ code: 'too-soon', points: -30, params: { n: 4 } });
  });

  it('blocks a recipe with a veto, but keeps the points', () => {
    const score = scoreRecipe(input({ ratings: [rating(P2, 1)] }));
    expect(score.blocks).toEqual(['veto']);
    expect(score.blockParams.veto).toEqual({ name: 'Ben' });
    expect(score.points).toBe(15);
  });

  it('takes points off for a disliked food', () => {
    const score = scoreRecipe(input({ people: [{ ...P1, dislikes: ['zwiebel'] }, P2] }));
    expect(score.points).toBe(-10);
    expect(score.reasons).toContainEqual({
      code: 'dislike',
      points: -25,
      params: { name: 'Anna', food: 'Zwiebel' },
    });
  });

  it('never blocks on a basic spice without availability (M9)', () => {
    const dish = recipe('Reis', [{ foodId: 'safran', amount: 1, unit: 'g' }], 30);
    expect(scoreRecipe(input({ recipe: dish })).blocks).toEqual([]);
    const strict = { ...dish, spicesBasic: false as const };
    expect(scoreRecipe(input({ recipe: strict })).blocks).toEqual(['unavailable']);
  });

  it('blocks a food that is hard to get unless enough is in the pantry', () => {
    const spargel = recipe('Spargel', [{ foodId: 'spargel', amount: 250, unit: 'g' }], 30);
    expect(scoreRecipe(input({ recipe: spargel })).blocks).toEqual(['unavailable']);
    expect(scoreRecipe(input({ recipe: spargel })).blockParams.unavailable).toEqual({
      food: 'Spargel',
    });
    const kilo = [item('spargel', { amount: 1, unit: 'kg' })];
    expect(scoreRecipe(input({ recipe: spargel, pantry: kilo })).blocks).toEqual([]);
    const little = [item('spargel', { amount: 300, unit: 'g' })];
    expect(scoreRecipe(input({ recipe: spargel, pantry: little })).blocks).toEqual(['unavailable']);
    const unmeasured = [item('spargel')];
    expect(scoreRecipe(input({ recipe: spargel, pantry: unmeasured })).blocks).toEqual([]);
  });

  it('converts the stock over the measures of the food (K6)', () => {
    const hard = new Map([['zwiebel', food('zwiebel', 'Zwiebel', [], [6])]]);
    const dish = recipe('Zwiebeln', [{ foodId: 'zwiebel', amount: 2, unit: 'stueck' }], 30);
    const slot1 = { date: '2026-11-24', mealId: 'abend', personIds: [P1.id], persons: 1 };
    const blocks = (grams: number) =>
      scoreRecipe(
        input({
          recipe: dish,
          slot: slot1,
          people: [P1],
          foods: hard,
          pantry: [item('zwiebel', { amount: grams, unit: 'g' })],
        }),
      ).blocks;
    expect(blocks(500)).not.toContain('unavailable');
    expect(blocks(100)).toContain('unavailable');
  });

  it('counts a bottle in the fill of the product', () => {
    const wine: Product = {
      id: id(400),
      name: 'Testwein',
      foodId: 'testwein',
      eans: [],
      packUnit: 'flasche',
      pack: { amount: 750, unit: 'ml' },
      prices: [],
    };
    const risotto = recipe('Risotto', [], 30, {
      ingredients: [{ name: 'Weißwein', foodId: 'testwein', amount: 1, unit: 'flasche' }],
    });
    const slot1 = { date: '2026-11-24', mealId: 'abend', personIds: [P1.id], persons: 1 };
    const score = (amount: number) =>
      scoreRecipe(
        input({
          recipe: risotto,
          slot: slot1,
          people: [P1],
          products: [wine],
          pantry: [item('testwein', { amount, unit: 'ml', productId: wine.id })],
        }),
      ).blocks;
    expect(score(500)).toContain('unavailable');
    expect(score(750)).not.toContain('unavailable');
  });

  it('blocks by diet and intolerance', () => {
    const lachs = recipe('Lachs', [{ foodId: 'lachs', amount: 150, unit: 'g' }], 20);
    const vegetarian = { ...P1, diet: 'vegetarian' as const };
    expect(scoreRecipe(input({ recipe: lachs, people: [vegetarian, P2] })).blocks).toEqual([
      'diet',
    ]);
    const nuts = recipe('Nusskuchen', [{ foodId: 'haselnuss', amount: 50, unit: 'g' }], 20);
    const allergic = { ...P2, intolerances: ['haselnuss'] };
    expect(scoreRecipe(input({ recipe: nuts, people: [P1, allergic] })).blocks).toEqual([
      'intolerance',
    ]);
  });

  it('blocks a whole avoided group, unless the food is an exception (M10)', () => {
    const walnuss: Food = {
      ...food('walnuss', 'Walnuss', [], ALL),
      allergens: ['schalenfruechte'],
    };
    const foods = new Map([...FOODS, [walnuss.id, walnuss]]);
    const cake = recipe('Nusskuchen', [{ foodId: 'walnuss', amount: 50, unit: 'g' }], 20);
    const person = (except: string[]): Person => ({
      ...P2,
      avoidGroups: [{ group: 'schalenfruechte', except }],
    });
    expect(scoreRecipe(input({ recipe: cake, foods, people: [P1, person([])] })).blocks).toEqual([
      'intolerance',
    ]);
    expect(
      scoreRecipe(input({ recipe: cake, foods, people: [P1, person(['walnuss'])] })).blocks,
    ).toEqual([]);
  });

  it('only takes points off for a cross-allergy group (M10)', () => {
    const apfel: Food = { ...food('apfel', 'Apfel', [], ALL), allergens: ['birke'] };
    const foods = new Map([...FOODS, [apfel.id, apfel]]);
    const dish = recipe('Apfelmus', [{ foodId: 'apfel', amount: 200, unit: 'g' }], 20);
    const allergic: Person = { ...P1, avoidGroups: [{ group: 'birke', except: [] }] };
    const score = scoreRecipe(input({ recipe: dish, foods, people: [allergic, P2] }));
    expect(score.blocks).toEqual([]);
    expect(score.reasons).toContainEqual({
      code: 'dislike',
      points: -25,
      params: { name: 'Anna', food: 'Apfel' },
    });
  });

  it('blocks a recipe longer than the minutes to cook that day', () => {
    const score = scoreRecipe(input({ settings: withMinutes(30) }));
    expect(score.blocks).toEqual(['too-long']);
    expect(score.blockParams['too-long']).toEqual({ n: 40, m: 30 });
    expect(scoreRecipe(input({ settings: withMinutes(0) })).blocks).toEqual(['too-long']);
  });

  it('assumes the household’s minutes for a recipe without a time', () => {
    const untimed = recipe('Eintopf', [{ foodId: 'zwiebel', amount: 50, unit: 'g' }], undefined);
    const score = scoreRecipe(input({ recipe: untimed }));
    expect(score.blocks).toEqual([]);
    expect(score.reasons).toContainEqual({ code: 'unknown-time', points: 0, params: {} });
    const longer = { ...defaultSettings, unknownRecipeMinutes: 50 };
    expect(scoreRecipe(input({ recipe: untimed, settings: longer })).blocks).toEqual(['too-long']);
  });

  it('blocks a recipe with a fixed amount and hints at one still to review', () => {
    const cake = recipe('Kuchen', [{ foodId: 'haselnuss', amount: 100, unit: 'g' }], 40, {
      basis: { kind: 'fixed', amount: 1, unit: 'Springform' },
      status: 'review',
    });
    const score = scoreRecipe(input({ recipe: cake }));
    expect(score.blocks).toEqual(['fixed-basis']);
    expect(score.reasons).toContainEqual({ code: 'review', points: 0, params: {} });
  });

  it('counts at most `expiringMax` foods that expire soon and names the first two', () => {
    const three = recipe(
      'Gemüsepfanne',
      [{ foodId: 'spinat' }, { foodId: 'zwiebel' }, { foodId: 'kuerbis' }],
      30,
    );
    const pantry = ['spinat', 'zwiebel', 'kuerbis'].map((f) =>
      item(f, { bestBefore: '2026-11-24' }),
    );
    const score = scoreRecipe(input({ recipe: three, pantry }));
    expect(score.reasons[0]).toEqual({
      code: 'expiring',
      points: 60,
      params: { food: 'Kürbis', food2: 'Spinat' },
    });
  });
});

describe('scoreRecipe with the health rules (M8)', () => {
  const fishFoods = new Map([
    ...FOODS,
    ['dorsch', { ...food('dorsch', 'Dorsch', [], ALL, 'fish'), aisle: 'fisch' as const }],
  ]);
  const fish = recipe(
    'Dorsch mit Kürbis',
    [
      { foodId: 'dorsch', amount: 150, unit: 'g' },
      { foodId: 'kuerbis', amount: 200, unit: 'g' },
    ],
    30,
  );

  it('without a week the points stay as before', () => {
    const plain = scoreRecipe(input({ recipe: fish, foods: fishFoods }));
    expect(plain.reasons.map((r) => r.code)).not.toContain('fish-missing');
    expect(plain.reasons.map((r) => r.code)).not.toContain('vegetables');
  });

  it('with a week a missing fish dish and the vegetables add points', () => {
    const plain = scoreRecipe(input({ recipe: fish, foods: fishFoods }));
    const week = scoreRecipe(
      input({ recipe: fish, foods: fishFoods, week: { meat: 0, fish: 0, legumes: 0 } }),
    );
    // Kürbis is vegetables, Dorsch is fish: 1 of 2, 15 × ½ rounds to 8.
    expect(week.points).toBe(plain.points + 25 + 8);
    expect(week.reasons).toContainEqual({
      code: 'fish-missing',
      points: 25,
      params: { n: 0, min: 1 },
    });
  });
});

describe('occasion reason (T4)', () => {
  const near = (days: number, tags: string[], title = 'Geburtstag Anna') => ({
    typeId: 'geburtstag',
    name: 'Geburtstag',
    tags,
    title,
    start: '2026-11-29',
    days,
  });
  const cake = recipe('Marmorkuchen', [{ foodId: 'zwiebel', amount: 50, unit: 'g' }], 60, {
    tags: ['Kuchen '],
  });

  it('adds the weight once for the nearest special day with a matching tag', () => {
    const plain = scoreRecipe(input({ recipe: cake }));
    const score = scoreRecipe(input({ recipe: cake, occasions: [near(5, ['kuchen', 'torte'])] }));
    expect(score.points).toBe(plain.points + 30);
    expect(score.reasons).toContainEqual({
      code: 'occasion',
      points: 30,
      params: { name: 'Geburtstag', title: 'Geburtstag Anna', days: 5 },
    });
  });

  it('gives no reason without a matching tag', () => {
    const score = scoreRecipe(input({ recipe: cake, occasions: [near(5, ['salat'])] }));
    expect(score.reasons.map((r) => r.code)).not.toContain('occasion');
  });

  it('counts only the nearer of two matching special days', () => {
    const plain = scoreRecipe(input({ recipe: cake }));
    const score = scoreRecipe(
      input({
        recipe: cake,
        occasions: [near(2, ['kuchen'], 'Nah'), near(6, ['kuchen'], 'Fern')],
      }),
    );
    expect(score.points).toBe(plain.points + 30);
    const reasons = score.reasons.filter((r) => r.code === 'occasion');
    expect(reasons).toHaveLength(1);
    expect(reasons[0]?.params).toMatchObject({ title: 'Nah', days: 2 });
  });

  it('skips the nearer one without a matching tag and takes the next', () => {
    const score = scoreRecipe(
      input({ recipe: cake, occasions: [near(1, ['salat'], 'Nah'), near(4, ['kuchen'], 'Fern')] }),
    );
    expect(score.reasons.find((r) => r.code === 'occasion')?.params).toMatchObject({
      title: 'Fern',
    });
  });

  it('shows no reason at weight 0', () => {
    const settings = {
      ...defaultSettings,
      planWeights: { ...defaultSettings.planWeights, occasion: 0 },
    };
    const score = scoreRecipe(input({ recipe: cake, settings, occasions: [near(5, ['kuchen'])] }));
    expect(score.reasons.map((r) => r.code)).not.toContain('occasion');
  });
});

describe('enoughInPantry with a count without unit (K12, ADR-073)', () => {
  const garlic = food('knoblauch', 'Knoblauch', [], [6]);
  const withGarlic = (pantry: PantryItem[]) =>
    scoreRecipe(
      input({
        recipe: {
          ...recipe('Aioli', [], 20),
          ingredients: [{ amount: 3, name: 'Knoblauchzehen', foodId: 'knoblauch' }],
        },
        foods: new Map([...FOODS, ['knoblauch', garlic]]),
        pantry,
      }),
    );
  it('is enough with 1 stueck, not with a tenth of one', () => {
    const reasons = (p: PantryItem[]) => !withGarlic(p).blocks.includes('unavailable');
    expect(reasons([item('knoblauch', { amount: 1, unit: 'stueck' })])).toBe(true);
    expect(reasons([item('knoblauch', { amount: 0.1, unit: 'stueck' })])).toBe(false);
  });
});

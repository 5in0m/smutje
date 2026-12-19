// Tests the pure shopping list functions with fixed data: key, list from plan and pantry, products, differences, total, status, bottles in the fill (ADR-013, ADR-017, ADR-048).
import { describe, expect, it } from 'vitest';
import type {
  Food,
  LineStatus,
  PantryItem,
  PlanEntry,
  Product,
  Recipe,
  ShoppingEvent,
  ShoppingLine,
} from './schema.ts';
import { defaultSettings } from './settings.ts';
import {
  buildShoppingList,
  canTransition,
  estimateTotalCents,
  lineKey,
  lineState,
  sameLine,
} from './shopping.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const RECIPE = id(1);
const food = (foodId: string, name: string, aisle: Food['aisle']): Food => ({
  id: foodId,
  name,
  synonyms: [],
  aisle,
  season: [],
  available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  diet: 'vegan',
});
const foods = [
  food('spaghetti', 'Spaghetti', 'trockenware'),
  food('zwiebel', 'Zwiebel', 'gemuese'),
  // Unticked as basic spice, so that the plain tests keep a salt line; the spice tests come last (M9).
  { ...food('salz', 'Salz', 'gewuerze'), basic: false },
];
const recipe: Recipe = {
  id: RECIPE,
  status: 'approved',
  title: 'Spaghetti mit Zwiebeln',
  basis: { kind: 'person' },
  ingredients: [
    { amount: 100, unit: 'g', name: 'Spaghetti', foodId: 'spaghetti' },
    { amount: 0.5, unit: 'stueck', name: 'Zwiebel', foodId: 'zwiebel' },
    { name: 'Salz', foodId: 'salz' },
  ],
  steps: ['Kochen.'],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};
const entry = (
  n: number,
  date: string,
  persons: number,
  extra: Partial<PlanEntry> = {},
): PlanEntry => ({
  id: id(100 + n),
  date,
  mealId: 'abend',
  recipeId: RECIPE,
  persons,
  cooked: false,
  ...extra,
});
const plan: PlanEntry[] = [
  entry(1, '2026-11-23', 4),
  entry(2, '2026-11-25', 2),
  entry(3, '2026-11-30', 4),
  entry(4, '2026-11-24', 4, { cooked: true }),
  {
    id: id(105),
    date: '2026-11-26',
    mealId: 'abend',
    text: 'Essen bei Freunden',
    persons: 2,
    cooked: false,
  },
];
const stock = (n: number, extra: Partial<PantryItem>): PantryItem => ({
  id: id(200 + n),
  name: 'Vorrat',
  locationId: 'vorratsschrank',
  ...extra,
});
const noodles: Product = {
  id: id(300),
  name: 'Spaghetti',
  foodId: 'spaghetti',
  eans: [],
  pack: { amount: 500, unit: 'g' },
  prices: [{ at: '2026-11-12T10:00:00.000Z', by: id(900), cents: 199 }],
};

const build = (pantry: PantryItem[] = [], products: Product[] = [], entries = plan) =>
  buildShoppingList({
    from: '2026-11-23',
    to: '2026-11-29',
    plan: entries,
    recipes: [recipe],
    pantry,
    products,
    foods,
    settings: defaultSettings,
  });
const byKey = (lines: ShoppingLine[], key: string) => lines.find((line) => line.key === key);

describe('lineKey', () => {
  it('uses food and family, else the normalized name and the unit', () => {
    expect(lineKey({ foodId: 'spaghetti', name: 'Spaghetti', unit: 'g' })).toBe('spaghetti|mass');
    expect(lineKey({ foodId: 'milch', name: 'Milch', unit: 'el' })).toBe('milch|volume');
    expect(lineKey({ foodId: 'zwiebel', name: 'Zwiebel', unit: 'stueck' })).toBe('zwiebel|stueck');
    expect(lineKey({ foodId: 'salz', name: 'Salz' })).toBe('salz|-');
    expect(lineKey({ name: '  Frische  Hefe ' })).toBe('name|frische hefe|-');
    expect(lineKey({ name: 'Hefe', unit: 'packung' })).toBe('name|hefe|packung');
  });
});

describe('buildShoppingList: ingredient without amount (P55)', () => {
  const oilFood = food('olivenoel', 'Olivenöl', 'oele-saucen');
  const oilRecipe = (ingredient: Recipe['ingredients'][number]): Recipe => ({
    ...recipe,
    ingredients: [ingredient],
  });
  const run = (ingredient: Recipe['ingredients'][number], pantry: PantryItem[]) =>
    buildShoppingList({
      from: '2026-11-23',
      to: '2026-11-29',
      plan: [entry(1, '2026-11-23', 2)],
      recipes: [oilRecipe(ingredient)],
      pantry,
      products: [],
      foods: [oilFood],
      settings: defaultSettings,
    });

  it('drops a line without amount when the food is in the pantry with an amount', () => {
    expect(
      run({ name: 'Olivenöl', foodId: 'olivenoel' }, [
        stock(1, { foodId: 'olivenoel', amount: 500, unit: 'ml' }),
      ]),
    ).toEqual([]);
  });

  it('keeps the line, marked, when the pantry item has no amount', () => {
    expect(
      run({ name: 'Olivenöl', foodId: 'olivenoel' }, [stock(1, { foodId: 'olivenoel' })]),
    ).toMatchObject([{ inPantry: true }]);
  });

  it('drops a line with amount when the pantry has enough', () => {
    expect(
      run({ amount: 2, unit: 'el', name: 'Olivenöl', foodId: 'olivenoel' }, [
        stock(1, { foodId: 'olivenoel', amount: 500, unit: 'ml' }),
      ]),
    ).toEqual([]);
  });
});

describe('buildShoppingList', () => {
  it('skips a prepared entry like a cooked one (J4)', () => {
    const prepared = plan.map((e) => (e.id === id(101) ? { ...e, prepared: { takes: [] } } : e));
    expect(build([], [], prepared)).not.toEqual(build());
    expect(build([], [], prepared)).toEqual(
      build(
        [],
        [],
        plan.filter((e) => e.id !== id(101)),
      ),
    );
  });

  it('sums the range without cooked entries, by aisle', () => {
    expect(build()).toEqual([
      {
        key: 'zwiebel|stueck',
        name: 'Zwiebel',
        foodId: 'zwiebel',
        amount: 3,
        unit: 'stueck',
        aisle: 'gemuese',
        inPantry: false,
        manual: false,
        recipeIds: [RECIPE],
      },
      {
        key: 'spaghetti|mass',
        name: 'Spaghetti',
        foodId: 'spaghetti',
        amount: 600,
        unit: 'g',
        aisle: 'trockenware',
        inPantry: false,
        manual: false,
        recipeIds: [RECIPE],
      },
      {
        key: 'salz|-',
        name: 'Salz',
        foodId: 'salz',
        aisle: 'gewuerze',
        inPantry: false,
        manual: false,
        recipeIds: [RECIPE],
      },
    ]);
  });

  it('subtracts pantry of the same family, marks another family, ignores a former staple', () => {
    expect(
      byKey(build([stock(1, { foodId: 'spaghetti', amount: 200, unit: 'g' })]), 'spaghetti|mass'),
    ).toMatchObject({ amount: 400, unit: 'g', inPantry: false });
    // Since V10 „Immer da“ has no effect; the minimum hangs at the food (ADR-053).
    expect(byKey(build([stock(1, { foodId: 'salz', staple: true })]), 'salz|-')).toMatchObject({
      inPantry: true,
    });
    expect(
      byKey(
        build([stock(1, { foodId: 'spaghetti', amount: 1, unit: 'packung' })]),
        'spaghetti|mass',
      ),
    ).toMatchObject({ amount: 600, unit: 'g', inPantry: true });
    expect(
      byKey(build([stock(1, { foodId: 'spaghetti', amount: 1, unit: 'kg' })]), 'spaghetti|mass'),
    ).toBeUndefined();
  });

  it('converts back to kg from 1000 g and rounds count units up after summing', () => {
    const many = [entry(1, '2026-11-23', 5), entry(2, '2026-11-24', 5), entry(3, '2026-11-25', 1)];
    const lines = build([], [], many);
    expect(byKey(lines, 'spaghetti|mass')).toMatchObject({ amount: 1.1, unit: 'kg' });
    expect(byKey(lines, 'zwiebel|stueck')).toMatchObject({ amount: 6, unit: 'stueck' });
    const odd = build([], [], [entry(1, '2026-11-23', 2), entry(2, '2026-11-24', 1)]);
    expect(byKey(odd, 'zwiebel|stueck')).toMatchObject({ amount: 2 });
  });

  it('takes the product whose pack fits and prices the packs', () => {
    const lines = build([stock(1, { foodId: 'salz' })], [noodles]);
    expect(byKey(lines, 'spaghetti|mass')).toMatchObject({
      amount: 600,
      productId: noodles.id,
      productName: 'Spaghetti',
      pack: { amount: 500, unit: 'g' },
      packs: 2,
      unitPriceCents: 199,
    });
    expect(estimateTotalCents(lines)).toEqual({ cents: 398, unknown: 2 });
  });

  it('prefers the product with the newest price, then the name', () => {
    const newer: Product = {
      ...noodles,
      id: id(301),
      name: 'Bio-Spaghetti',
      prices: [{ at: '2026-11-20T10:00:00.000Z', by: id(900), cents: 249 }],
    };
    const sameDay: Product = { ...noodles, id: id(302), name: 'Albi-Spaghetti' };
    const unfit: Product = {
      ...newer,
      id: id(303),
      name: 'Lose',
      pack: { amount: 1, unit: 'stueck' },
    };
    expect(byKey(build([], [noodles, newer, unfit]), 'spaghetti|mass')?.productId).toBe(newer.id);
    expect(byKey(build([], [noodles, sameDay]), 'spaghetti|mass')?.productId).toBe(sameDay.id);
  });

  it('scales a fixed basis with the multiple', () => {
    const cake: Recipe = {
      ...recipe,
      id: id(2),
      basis: { kind: 'fixed', amount: 1, unit: 'Blech' },
    };
    const lines = buildShoppingList({
      from: '2026-11-23',
      to: '2026-11-29',
      plan: [
        entry(1, '2026-11-23', 8, { recipeId: cake.id, multiple: 2 }),
        entry(2, '2026-11-24', 8, { recipeId: cake.id }),
      ],
      recipes: [cake],
      pantry: [],
      products: [],
      foods,
      settings: defaultSettings,
    });
    expect(byKey(lines, 'spaghetti|mass')).toMatchObject({ amount: 300, recipeIds: [cake.id] });
  });
});

describe('buildShoppingList with the fill of a product', () => {
  const wine: Product = {
    id: id(310),
    name: 'Testwein',
    foodId: 'testwein',
    eans: [],
    packUnit: 'flasche',
    pack: { amount: 750, unit: 'ml' },
    prices: [{ at: '2026-11-12T10:00:00.000Z', by: id(900), cents: 499 }],
  };
  const chips: Product = {
    id: id(311),
    name: 'Testchips',
    foodId: 'testchips',
    eans: [],
    packUnit: 'tuete',
    prices: [],
  };
  const dish = (ingredients: Recipe['ingredients']): Recipe => ({
    ...recipe,
    id: id(3),
    basis: { kind: 'fixed', amount: 1, unit: 'Topf' },
    ingredients,
  });
  const once = (r: Recipe, pantry: PantryItem[], products: Product[]) =>
    buildShoppingList({
      from: '2026-11-23',
      to: '2026-11-29',
      plan: [entry(1, '2026-11-23', 2, { recipeId: r.id })],
      recipes: [r],
      pantry,
      products,
      foods: [
        ...foods,
        food('testwein', 'Testwein', 'getraenke'),
        food('testchips', 'Testchips', 'snacks'),
      ],
      settings: defaultSettings,
    });

  it('adds a bottle and ml into one line in ml', () => {
    const risotto = dish([
      { amount: 1, unit: 'flasche', name: 'Weißwein', foodId: 'testwein' },
      { amount: 200, unit: 'ml', name: 'Weißwein', foodId: 'testwein' },
    ]);
    expect(once(risotto, [], [wine])).toEqual([
      expect.objectContaining({
        key: 'testwein|volume',
        amount: 950,
        unit: 'ml',
        productId: wine.id,
        pack: { amount: 750, unit: 'ml' },
        packs: 2,
        packUnit: 'flasche',
      }),
    ]);
  });

  it('takes a product without fill for a need in its count unit', () => {
    const party = dish([{ amount: 2, unit: 'packung', name: 'Chips', foodId: 'testchips' }]);
    const [line] = once(party, [], [chips]);
    expect(line).toMatchObject({ productId: chips.id, packs: 2, packUnit: 'tuete' });
    expect(line?.pack).toBeUndefined();
  });

  it('marks stock without fill only as in the pantry', () => {
    const party = dish([{ amount: 200, unit: 'g', name: 'Chips', foodId: 'testchips' }]);
    const tueten = stock(9, {
      foodId: 'testchips',
      productId: chips.id,
      amount: 3,
      unit: 'packung',
    });
    expect(once(party, [tueten], [chips])).toEqual([
      expect.objectContaining({ amount: 200, unit: 'g', inPantry: true }),
    ]);
  });
});

describe('buildShoppingList: whole and part (K11, ADR-073)', () => {
  const garlic = food('knoblauch', 'Knoblauch', 'gemuese');
  const thyme = food('thymian', 'Thymian', 'kraeuter');
  const onion = food('zwiebel', 'Zwiebel', 'gemuese');
  const parsley = food('petersilie', 'Petersilie', 'kraeuter');
  const dish = (ingredients: Recipe['ingredients']): Recipe => ({ ...recipe, ingredients });
  const run = (
    ingredients: Recipe['ingredients'],
    pantry: PantryItem[] = [],
    products: Product[] = [],
  ) =>
    buildShoppingList({
      from: '2026-11-23',
      to: '2026-11-29',
      plan: [entry(1, '2026-11-23', 1)],
      recipes: [dish(ingredients)],
      pantry,
      products,
      foods: [garlic, thyme, onion, parsley],
      settings: defaultSettings,
    });

  it('sums cloves, a bulb and grams of garlic into whole bulbs', () => {
    const lines = run([
      { amount: 3, name: 'Knoblauchzehen', foodId: 'knoblauch' },
      { amount: 1, unit: 'zehe', name: 'Knoblauch', foodId: 'knoblauch' },
      { amount: 20, unit: 'g', name: 'Knoblauch', foodId: 'knoblauch' },
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ key: 'knoblauch|stueck', amount: 1, unit: 'stueck' });
  });

  it('counts a bulb and cloves together', () => {
    const lines = run([
      { amount: 1, name: 'Knolle Knoblauch', foodId: 'knoblauch' },
      { amount: 3, name: 'Knoblauchzehen', foodId: 'knoblauch' },
    ]);
    expect(lines).toMatchObject([{ key: 'knoblauch|stueck', amount: 2 }]);
  });

  it('subtracts a bulb in the pantry from cloves', () => {
    const lines = run(
      [{ amount: 3, name: 'Knoblauchzehen', foodId: 'knoblauch' }],
      [stock(1, { foodId: 'knoblauch', amount: 1, unit: 'stueck' })],
    );
    expect(lines).toEqual([]);
  });

  it('counts a number without unit as Stück against the pantry', () => {
    const lines = run(
      [{ amount: 2, name: 'Zwiebeln', foodId: 'zwiebel' }],
      [stock(1, { foodId: 'zwiebel', amount: 3, unit: 'stueck' })],
    );
    expect(lines).toEqual([]);
  });

  it('buys sprigs of thyme by the bunch', () => {
    const lines = run([{ amount: 5, name: 'Thymianzweige', foodId: 'thymian' }]);
    expect(lines).toMatchObject([{ key: 'thymian|bund', amount: 1, unit: 'bund' }]);
  });

  it('lets the fill of a product decide over the buying unit', () => {
    const net: Product = {
      id: id(320),
      name: 'Knoblauch 3 Stück Netz',
      foodId: 'knoblauch',
      eans: [],
      pack: { amount: 3, unit: 'stueck' },
      prices: [],
    };
    const lines = run(
      [{ amount: 5, unit: 'stueck', name: 'Knoblauch', foodId: 'knoblauch' }],
      [],
      [net],
    );
    expect(lines).toMatchObject([{ key: 'knoblauch|stueck', packs: 2 }]);
  });

  it('keeps volume where parsley has no density', () => {
    const lines = run([{ amount: 2, unit: 'el', name: 'Petersilie', foodId: 'petersilie' }]);
    expect(lines).toMatchObject([{ key: 'petersilie|volume' }]);
  });
});

describe('sameLine', () => {
  it('ignores openedAt', () => {
    const [line] = build();
    if (line === undefined) throw new Error('no line');
    expect(sameLine({ ...line, openedAt: '2026-12-10T08:00:00.000Z' }, line)).toBe(true);
  });

  it('ignores planAmount (E22)', () => {
    const [line] = build();
    if (line === undefined) throw new Error('no line');
    expect(sameLine({ ...line, planAmount: { amount: 1, unit: 'g' } }, line)).toBe(true);
  });

  it('sees another amount', () => {
    const [line] = build();
    if (line === undefined) throw new Error('no line');
    expect(sameLine({ ...line, amount: (line.amount ?? 0) + 1 }, line)).toBe(false);
  });
});

describe('canTransition', () => {
  const allowed = [
    'planned>bought',
    'planned>not-bought',
    'not-bought>discarded',
    'not-bought>planned',
  ];
  const statuses: LineStatus[] = ['planned', 'bought', 'not-bought', 'discarded'];
  for (const from of statuses) {
    for (const to of statuses) {
      const pair = `${from}>${to}`;
      it(`${pair} is ${String(allowed.includes(pair))}`, () => {
        expect(canTransition(from, to)).toBe(allowed.includes(pair));
      });
    }
  }

  it('allows planned → planned only with a store („Anderswo planen“, ADR-014)', () => {
    expect(canTransition('planned', 'planned', true)).toBe(true);
    expect(canTransition('not-bought', 'planned', true)).toBe(true);
    expect(canTransition('bought', 'planned', true)).toBe(false);
    expect(canTransition('discarded', 'planned', true)).toBe(false);
  });
});

describe('lineState', () => {
  const event = (
    n: number,
    basedOn: string | null,
    status: LineStatus,
    extra: Partial<ShoppingEvent> = {},
  ): ShoppingEvent => ({
    id: id(400 + n),
    listId: id(500),
    key: 'spaghetti|mass',
    basedOn,
    status,
    at: `2026-11-23T10:0${String(9 - n)}:00.000Z`,
    ...extra,
  });
  const e1 = event(1, null, 'bought');
  const e2 = event(2, null, 'not-bought');

  it('is planned without events', () => {
    expect(lineState([])).toEqual({ status: 'planned', heads: [] });
  });

  it('takes the status of the only head', () => {
    expect(lineState([e1])).toEqual({ status: 'bought', heads: [e1] });
    const e4 = event(4, e2.id, 'discarded');
    expect(lineState([e2, e4]).status).toBe('discarded');
  });

  it('is a conflict with two heads, sorted by time, not by order', () => {
    expect(lineState([e1, e2])).toEqual({ status: 'conflict', heads: [e2, e1] });
  });

  it('is resolved by an event that names the other head', () => {
    const e3 = event(3, e1.id, 'bought', { resolves: [e2.id] });
    expect(lineState([e1, e2, e3])).toEqual({ status: 'bought', heads: [e3] });
  });
});

describe('buildShoppingList with measures', () => {
  const withMeasures = (foodId: string, measures: Food['measures'], extra: Partial<Food> = {}) => ({
    ...food(foodId, foodId, 'kuehlregal'),
    measures,
    ...extra,
  });
  const dish = (n: number, ingredients: Recipe['ingredients']): Recipe => ({
    ...recipe,
    id: id(n),
    basis: { kind: 'fixed', amount: 1, unit: 'Topf' },
    ingredients,
  });
  const run = (input: {
    recipes: Recipe[];
    foods: Food[];
    pantry?: PantryItem[];
    products?: Product[];
  }) =>
    buildShoppingList({
      from: '2026-11-23',
      to: '2026-11-29',
      plan: input.recipes.map((r, i) => entry(10 + i, '2026-11-23', 2, { recipeId: r.id })),
      recipes: input.recipes,
      pantry: input.pantry ?? [],
      products: input.products ?? [],
      foods: input.foods,
      settings: defaultSettings,
    });
  const cream = withMeasures('test-sahne', { gPerMl: 1 });
  const onion = withMeasures('test-zwiebel', { gPerUnit: { stueck: 80 } });

  it('covers ml of cream with grams in the pantry', () => {
    const lines = run({
      recipes: [dish(20, [{ amount: 200, unit: 'ml', name: 'Sahne', foodId: cream.id }])],
      foods: [cream],
      pantry: [stock(1, { foodId: cream.id, amount: 200, unit: 'g' })],
    });
    expect(lines).toEqual([]);
  });

  it('covers pieces of onion with grams and lists the rest in grams', () => {
    const pantry = [stock(1, { foodId: onion.id, amount: 500, unit: 'g' })];
    const two = run({
      recipes: [dish(20, [{ amount: 2, unit: 'stueck', name: 'Zwiebel', foodId: onion.id }])],
      foods: [onion],
      pantry,
    });
    expect(two).toEqual([]);
    const eight = run({
      recipes: [dish(20, [{ amount: 8, unit: 'stueck', name: 'Zwiebel', foodId: onion.id }])],
      foods: [onion],
      pantry,
    });
    expect(eight).toEqual([
      expect.objectContaining({ key: `${onion.id}|mass`, amount: 140, unit: 'g' }),
    ]);
  });

  it('stays as before without a measure', () => {
    const plain = food('test-x', 'X', 'kuehlregal');
    const lines = run({
      recipes: [dish(20, [{ amount: 200, unit: 'ml', name: 'X', foodId: plain.id }])],
      foods: [plain],
      pantry: [stock(1, { foodId: plain.id, amount: 200, unit: 'g' })],
    });
    expect(lines).toEqual([
      expect.objectContaining({ key: 'test-x|volume', amount: 200, unit: 'ml', inPantry: true }),
    ]);
  });

  it('sums ml and g of two recipes in the family of the first ingredient', () => {
    const lines = run({
      recipes: [
        dish(20, [{ amount: 200, unit: 'ml', name: 'Sahne', foodId: cream.id }]),
        dish(21, [{ amount: 100, unit: 'g', name: 'Sahne', foodId: cream.id }]),
      ],
      foods: [cream],
    });
    expect(lines).toEqual([
      expect.objectContaining({ key: `${cream.id}|volume`, amount: 300, unit: 'ml' }),
    ]);
  });

  it('takes the family from the fill of a product', () => {
    const milk = withMeasures('test-milch', { gPerMl: 1.03 });
    const carton: Product = {
      id: id(320),
      name: 'Testmilch',
      foodId: milk.id,
      eans: [],
      pack: { amount: 1, unit: 'l' },
      prices: [],
    };
    const lines = run({
      recipes: [dish(20, [{ amount: 515, unit: 'g', name: 'Milch', foodId: milk.id }])],
      foods: [milk],
      products: [carton],
    });
    expect(lines).toEqual([
      expect.objectContaining({ key: `${milk.id}|volume`, amount: 500, unit: 'ml' }),
    ]);
  });

  it('keeps a tin and grams apart without a product', () => {
    const tomato = withMeasures('test-tomate', { gPerUnit: { stueck: 100 } });
    const lines = run({
      recipes: [
        dish(20, [
          { amount: 1, unit: 'dose', name: 'Tomaten', foodId: tomato.id },
          { amount: 200, unit: 'g', name: 'Tomaten', foodId: tomato.id },
        ]),
      ],
      foods: [tomato],
    });
    expect(lines.map((line) => line.key).sort()).toEqual([
      `${tomato.id}|dose`,
      `${tomato.id}|mass`,
    ]);
  });

  it('puts the recipe on the line of the minimum stock', () => {
    const kept = withMeasures('test-sahne', { gPerMl: 1 }, { keep: { min: 1, unit: 'kg' } });
    const lines = run({
      recipes: [dish(20, [{ amount: 200, unit: 'ml', name: 'Sahne', foodId: kept.id }])],
      foods: [kept],
    });
    expect(lines.map((line) => line.key)).toEqual([`${kept.id}|mass`]);
  });
});

describe('buildShoppingList with basic spices (M9, ADR-058)', () => {
  const spiceFoods = [
    food('salz', 'Salz', 'gewuerze'),
    food('oregano-getrocknet', 'Oregano getrocknet', 'gewuerze'),
    food('petersilie', 'Petersilie', 'kraeuter'),
  ];
  const spiced = (extra: Partial<Recipe> = {}): Recipe => ({
    ...recipe,
    basis: { kind: 'fixed', amount: 1, unit: 'Topf' },
    ingredients: [
      { amount: 1, unit: 'tl', name: 'Salz', foodId: 'salz' },
      { amount: 2, unit: 'tl', name: 'Oregano getrocknet', foodId: 'oregano-getrocknet' },
      { amount: 1, unit: 'bund', name: 'Petersilie', foodId: 'petersilie' },
    ],
    ...extra,
  });
  const run = (r: Recipe, foodList: Food[] = spiceFoods, pantry: PantryItem[] = []) =>
    buildShoppingList({
      from: '2026-11-23',
      to: '2026-11-29',
      plan: [entry(1, '2026-11-23', 2)],
      recipes: [r],
      pantry,
      products: [],
      foods: foodList,
      settings: defaultSettings,
    });

  it('leaves salt and dried oregano off, keeps fresh parsley', () => {
    expect(run(spiced()).map((line) => line.foodId)).toEqual(['petersilie']);
  });

  it('lists all three when the recipe turned the tick off', () => {
    const lines = run(spiced({ spicesBasic: false }));
    expect(lines.map((line) => line.foodId).sort()).toEqual([
      'oregano-getrocknet',
      'petersilie',
      'salz',
    ]);
  });

  it('lists a spice the household unticked', () => {
    const own = spiceFoods.map((f) => (f.id === 'salz' ? { ...f, basic: false } : f));
    expect(run(spiced(), own).map((line) => line.foodId)).toContain('salz');
  });

  it('still lists an empty salt with a minimum stock as keep', () => {
    const kept = spiceFoods.map((f) =>
      f.id === 'salz' ? { ...f, keep: { min: 500, unit: 'g' as const } } : f,
    );
    const line = run(spiced(), kept).find((l) => l.foodId === 'salz');
    expect(line?.keep).toBe(true);
  });
});

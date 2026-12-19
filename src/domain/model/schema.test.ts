// Tests the schemas: demo data is valid, strictness and the rules of ADR-008 and ADR-010 hold.
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';
import { demoRecipes } from './demo.ts';
import { validate } from './result.ts';
import {
  AISLES,
  birthdaySchema,
  occasionSchema,
  foodMeasuresSchema,
  foodSchema,
  packSchema,
  planEntrySchema,
  productSchema,
  recipeDraftSchema,
  recipeSchema,
  settingsSchema,
  defaultHealth,
  defaultPlanWeights,
  shoppingEventSchema,
  shoppingTripSchema,
  storeSchema,
  type RecipeDraft,
} from './schema.ts';
import { defaultSettings } from './settings.ts';

const [draft] = demoRecipes as [RecipeDraft, ...RecipeDraft[]];
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const codes = (input: unknown, schema: ZodType = recipeDraftSchema): string[] =>
  validate(schema, input).findings.map((f) => `${f.path}:${f.code}`);

describe('foodMeasuresSchema K10', () => {
  it('takes bare, buy and piece', () => {
    expect(
      foodMeasuresSchema.safeParse({
        bare: 'zehe',
        buy: 'stueck',
        piece: { one: 'Knolle', many: 'Knollen' },
      }).success,
    ).toBe(true);
  });

  it.each([
    [{ bare: 'g' }],
    [{ buy: 'dose' }],
    [{ piece: { one: '', many: 'x' } }],
    [{ piece: { one: 'x'.repeat(21), many: 'x' } }],
  ])('rejects %j', (value) => {
    expect(foodMeasuresSchema.safeParse(value).success).toBe(false);
  });
});

describe('recipe', () => {
  it('accepts every demo recipe', () => {
    for (const recipe of demoRecipes) expect(validate(recipeDraftSchema, recipe).ok).toBe(true);
  });

  it('rejects unknown fields', () => {
    expect(codes({ ...draft, extra: 1 })).toContain(':unrecognized_keys');
  });

  it('trims the title and rejects an empty one', () => {
    expect(codes({ ...draft, title: '   ' })).toContain('title:too_small');
  });

  it('limits the original servings to 100', () => {
    const result = validate(recipeDraftSchema, { ...draft, sourceServings: 101 });
    expect(result.findings).toContainEqual({
      level: 'error',
      path: 'sourceServings',
      code: 'too_big',
      params: { limit: 100 },
    });
  });

  it('needs a unit text for a fixed amount', () => {
    const basis = (unit: string) => ({ ...draft, basis: { kind: 'fixed', amount: 24, unit } });
    expect(validate(recipeDraftSchema, basis('')).ok).toBe(false);
    expect(validate(recipeDraftSchema, basis('Stück')).ok).toBe(true);
  });

  it('knows only the two statuses', () => {
    const full = { ...draft, id: id(1) };
    expect(validate(recipeSchema, { ...full, status: 'approved' }).ok).toBe(true);
    expect(validate(recipeSchema, { ...full, status: 'ok' }).ok).toBe(false);
  });

  it('knows only the listed review codes', () => {
    const note = (code: string) => ({ ...draft, reviewNotes: [{ path: 'title', code }] });
    expect(validate(recipeDraftSchema, note('duplicate')).ok).toBe(true);
    expect(validate(recipeDraftSchema, note('egal')).ok).toBe(false);
  });

  it('rejects an amount range without a lower end', () => {
    const input = { ...draft, ingredients: [{ name: 'x', amountMax: 3 }] };
    expect(codes(input)).toContain('ingredients.0.amountMax:amount-range');
  });

  it('rejects duplicate tags', () => {
    expect(codes({ ...draft, tags: ['a', 'a'] })).toContain('tags:duplicate-tag');
  });

  it('accepts only http and https as source link', () => {
    const source = (url: string) => ({ ...draft, source: { kind: 'link', url } });
    expect(validate(recipeDraftSchema, source('ftp://example.org')).ok).toBe(false);
    expect(validate(recipeDraftSchema, source('https://example.org/x')).ok).toBe(true);
  });
});

describe('cooking notes (N1)', () => {
  const withNotes = (stepNotes: { step: number; text: string }[]) => ({
    ...draft,
    steps: ['a', 'b', 'c'],
    stepNotes,
    id: id(1),
    status: 'approved',
  });

  it('refuses a note for step 5 when there are 3 steps', () => {
    expect(codes(withNotes([{ step: 5, text: 'x' }]), recipeSchema)).toEqual([
      'stepNotes:step-note-range',
    ]);
    expect(codes(withNotes([{ step: 2, text: 'x' }]), recipeSchema)).toEqual([]);
  });

  it('refuses two notes for the same step', () => {
    expect(
      codes({
        ...draft,
        stepNotes: [
          { step: 1, text: 'x' },
          { step: 1, text: 'y' },
        ],
      }),
    ).toEqual(['stepNotes:duplicate-step-note']);
  });

  it('stays valid without both fields', () => {
    expect(validate(recipeDraftSchema, draft).ok).toBe(true);
  });
});

describe('plan entry', () => {
  const entry = { id: id(1), date: '2026-11-19', mealId: 'abend', persons: 2, cooked: false };

  it('needs a recipe or a text', () => {
    expect(codes(entry, planEntrySchema)).toContain(':recipe-or-text');
    expect(validate(planEntrySchema, { ...entry, text: 'Reste' }).ok).toBe(true);
    expect(validate(planEntrySchema, { ...entry, recipeId: id(2) }).ok).toBe(true);
    // T4: `takeAway` is optional; an entry without it stays valid.
    expect(validate(planEntrySchema, { ...entry, recipeId: id(2), takeAway: true }).ok).toBe(true);
  });

  it('takes a cook log with the items as they were, or none', () => {
    const item = { id: id(3), name: 'Milch', amount: 1, unit: 'l', locationId: 'x', staple: false };
    const cooked = { ...entry, recipeId: id(2), cooked: true };
    const log = { takes: [{ take: 0.5, item }] };
    expect(validate(planEntrySchema, { ...cooked, cookLog: log }).ok).toBe(true);
    expect(validate(planEntrySchema, cooked).ok).toBe(true);
    expect(
      validate(planEntrySchema, { ...cooked, cookLog: { takes: [{ take: 0, item }] } }).ok,
    ).toBe(false);
  });

  it('stays valid without time, minutes, persons and origin (M1)', () => {
    const result = validate(planEntrySchema, { ...entry, text: 'Reste' });
    expect(result.ok && result.value).toEqual({ ...entry, text: 'Reste' });
  });

  it('takes time, minutes, persons and origin, and refuses 24:00 and a person twice', () => {
    const full = {
      ...entry,
      text: 'Reste',
      time: '18:00',
      minutes: 60,
      personIds: [id(4), id(5)],
      origin: 'auto',
    };
    expect(validate(planEntrySchema, full).ok).toBe(true);
    expect(codes({ ...full, time: '24:00' }, planEntrySchema)).toEqual(['time:time']);
    expect(codes({ ...full, personIds: [id(4), id(4)] }, planEntrySchema)).toEqual([
      'personIds:duplicate-person',
    ]);
  });
});

describe('settings', () => {
  it('accepts the defaults', () => {
    expect(validate(settingsSchema, defaultSettings).ok).toBe(true);
  });

  it('accepts ignoredTerms, optional and at most 200', () => {
    expect(validate(settingsSchema, { ...defaultSettings, ignoredTerms: ['wasser'] }).ok).toBe(
      true,
    );
    const many = Array.from({ length: 201 }, (_, i) => `t${String(i)}`);
    expect(validate(settingsSchema, { ...defaultSettings, ignoredTerms: many }).ok).toBe(false);
  });

  it('reads EUR when currency is missing and refuses other forms', () => {
    const stored: Record<string, unknown> = { ...defaultSettings };
    delete stored['currency'];
    const result = validate(settingsSchema, stored);
    expect(result.ok && result.value.currency).toBe('EUR');
    expect(validate(settingsSchema, { ...defaultSettings, currency: 'eur' }).ok).toBe(false);
  });

  it('reads 3 days when leftoverDays is missing and refuses 0 and 15', () => {
    const stored: Record<string, unknown> = { ...defaultSettings };
    delete stored['leftoverDays'];
    const result = validate(settingsSchema, stored);
    expect(result.ok && result.value.leftoverDays).toBe(3);
    expect(validate(settingsSchema, { ...defaultSettings, leftoverDays: 0 }).ok).toBe(false);
    expect(validate(settingsSchema, { ...defaultSettings, leftoverDays: 15 }).ok).toBe(false);
  });

  it('reads stored settings without the M1 fields: meals planned, 45 minutes', () => {
    const stored: Record<string, unknown> = {
      ...defaultSettings,
      meals: [{ id: 'abend', name: 'Abend' }],
    };
    delete stored['unknownRecipeMinutes'];
    const result = validate(settingsSchema, stored);
    expect(result.ok && result.value.meals).toEqual([
      { id: 'abend', name: 'Abend', planned: true },
    ]);
    expect(result.ok && result.value.unknownRecipeMinutes).toBe(45);
  });

  it('reads stored settings without health rules and without their weights (M8)', () => {
    const { tooMuch, missing, vegShare, wholegrain, ...oldWeights } = defaultSettings.planWeights;
    expect([tooMuch, missing, vegShare, wholegrain]).toEqual([40, 25, 15, 10]);
    const stored: Record<string, unknown> = { ...defaultSettings, planWeights: oldWeights };
    delete stored['health'];
    const result = validate(settingsSchema, stored);
    expect(result.ok && result.value.health).toEqual(defaultHealth);
    expect(result.ok && result.value.planWeights).toEqual(defaultPlanWeights);
  });

  it('refuses more fish at least than at most', () => {
    const health = { ...defaultHealth, fishMin: 3, fishMax: 2 };
    expect(codes({ ...defaultSettings, health }, settingsSchema)).toEqual([
      'health.fishMin:fish-range',
    ]);
  });

  it('refuses a meal window that ends before it starts, or a latest time before its end', () => {
    const meal = { id: 'abend', name: 'Abend' };
    const withMeal = (m: object) => ({ ...defaultSettings, meals: [{ ...meal, ...m }] });
    expect(codes(withMeal({ from: '19:00', to: '18:00' }), settingsSchema)).toEqual([
      'meals.0.to:meal-window',
    ]);
    expect(codes(withMeal({ to: '19:00', latest: '18:30' }), settingsSchema)).toEqual([
      'meals.0.latest:meal-latest',
    ]);
    expect(codes(withMeal({ cookMinutes: [45, 45] }), settingsSchema)).toEqual([
      'meals.0.cookMinutes:too_small',
    ]);
  });

  it('needs at least one household person', () => {
    const result = validate(settingsSchema, { ...defaultSettings, householdPersons: 0 });
    expect(result.findings).toContainEqual(
      expect.objectContaining({ path: 'householdPersons', code: 'too_small_number' }),
    );
  });
});

describe('food', () => {
  const food = {
    id: 'apfel',
    name: 'Apfel',
    synonyms: [],
    aisle: 'obst',
    available: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    diet: 'vegan',
  };

  it('wants the season months in ascending order', () => {
    expect(validate(foodSchema, { ...food, season: [8, 9, 10] }).ok).toBe(true);
    expect(codes({ ...food, season: [3, 2] }, foodSchema)).toContain('season:season-order');
  });

  it('accepts a season inside the availability', () => {
    expect(validate(foodSchema, { ...food, season: [4, 5, 6], available: [4, 5, 6] }).ok).toBe(
      true,
    );
    expect(validate(foodSchema, { ...food, season: [], available: [3] }).ok).toBe(true);
  });

  it('takes a minimum stock with both min and unit, or neither (V10)', () => {
    const plain = { ...food, season: [] };
    expect(validate(foodSchema, { ...plain, keep: {} }).ok).toBe(true);
    expect(validate(foodSchema, { ...plain, keep: { min: 2, unit: 'packung' } }).ok).toBe(true);
    expect(codes({ ...plain, keep: { min: 2 } }, foodSchema)).toContain('keep:keep-min-unit');
    expect(codes({ ...plain, keep: { unit: 'g' } }, foodSchema)).toContain('keep:keep-min-unit');
    expect(validate(foodSchema, { ...plain, locationId: 'tiefkuehler' }).ok).toBe(true);
  });

  it('wants at least one month of availability', () => {
    expect(validate(foodSchema, { ...food, season: [], available: [] }).ok).toBe(false);
  });

  it('takes measures within their bounds, only for the measure units (K5)', () => {
    const plain = { ...food, season: [] };
    expect(codes({ ...plain, measures: { gPerMl: 0 } }, foodSchema).length).toBeGreaterThan(0);
    expect(validate(foodSchema, { ...plain, measures: { gPerUnit: { dose: 5 } } }).ok).toBe(false);
    expect(
      validate(foodSchema, { ...plain, measures: { gPerMl: 1.03, gPerUnit: { stueck: 80 } } }).ok,
    ).toBe(true);
  });

  it('takes the own choice of a basic spice (M9)', () => {
    expect(validate(foodSchema, { ...food, season: [], basic: true }).ok).toBe(true);
    expect(validate(foodSchema, { ...food, season: [], basic: false }).ok).toBe(true);
  });

  it('takes spicesBasic on a recipe only as false (M9)', () => {
    expect(validate(recipeDraftSchema, { ...draft, spicesBasic: false }).ok).toBe(true);
    expect(validate(recipeDraftSchema, { ...draft, spicesBasic: true }).ok).toBe(false);
  });

  it('wants the available months in ascending order', () => {
    expect(codes({ ...food, season: [], available: [5, 4] }, foodSchema)).toContain(
      'available:available-order',
    );
  });

  it('wants the season inside the availability', () => {
    expect(codes({ ...food, season: [4, 5, 6], available: [5, 6] }, foodSchema)).toContain(
      'season:season-not-available',
    );
  });

  it('lists the aisles in store order, frozen food last', () => {
    expect([...AISLES]).toEqual([
      'obst',
      'gemuese',
      'kraeuter',
      'backwaren',
      'fleisch',
      'fisch',
      'kuehlregal',
      'eier',
      'trockenware',
      'konserven',
      'gewuerze',
      'oele-saucen',
      'international',
      'backzutaten',
      'suesses',
      'snacks',
      'getraenke',
      'drogerie',
      'haushalt',
      'garten',
      'tiefkuehl',
      'sonstiges',
    ]);
  });

  it('no longer knows the aisle milchprodukte', () => {
    expect(validate(foodSchema, { ...food, season: [], aisle: 'milchprodukte' }).ok).toBe(false);
  });

  it('takes a stored food without group, a known group, but no unknown one', () => {
    expect(validate(foodSchema, { ...food, season: [] }).ok).toBe(true);
    expect(validate(foodSchema, { ...food, season: [], group: 'huelsenfruechte' }).ok).toBe(true);
    expect(validate(foodSchema, { ...food, season: [], group: 'pilze' }).ok).toBe(false);
  });
});

describe('product', () => {
  const product = { id: id(1), name: 'Spaghetti', eans: [], prices: [] };

  it('checks the form of a barcode, not yet its check digit', () => {
    expect(codes({ ...product, eans: ['123'] }, productSchema)).toEqual(['eans.0:ean-format']);
    expect(validate(productSchema, { ...product, eans: ['1234567890123'] }).ok).toBe(true);
    expect(codes({ ...product, eans: ['12345678', '12345678'] }, productSchema)).toEqual([
      'eans:duplicate-ean',
    ]);
  });

  it('refuses a pack measured in packs', () => {
    expect(codes({ amount: 1, unit: 'packung' }, packSchema)).toEqual(['unit:pack-unit']);
    expect(validate(packSchema, { amount: 500, unit: 'g' }).ok).toBe(true);
  });

  it('takes a product without pack unit or with a known one, never an unknown one (ADR-048)', () => {
    expect(validate(productSchema, product).ok).toBe(true);
    expect(validate(productSchema, { ...product, packUnit: 'glas' }).ok).toBe(true);
    expect(validate(productSchema, { ...product, packUnit: 'kiste' }).ok).toBe(false);
  });

  it('keeps prices in whole cents', () => {
    const at = '2026-11-12T10:00:00.000Z';
    expect(
      validate(productSchema, { ...product, prices: [{ at, by: id(2), cents: 199 }] }).ok,
    ).toBe(true);
    expect(
      validate(productSchema, { ...product, prices: [{ at, by: id(2), cents: 1.99 }] }).ok,
    ).toBe(false);
  });
});

describe('store', () => {
  const shop = { id: id(1), name: 'Markt', aisleOrder: ['gemuese', 'obst'], foodIds: ['milch'] };

  it('takes a store with its own order and foods', () => {
    expect(validate(storeSchema, shop).ok).toBe(true);
    expect(validate(storeSchema, { ...shop, aisleOrder: [...AISLES] }).ok).toBe(true);
  });

  it('refuses an aisle or a food named twice', () => {
    expect(codes({ ...shop, aisleOrder: ['obst', 'obst'] }, storeSchema)).toEqual([
      'aisleOrder:duplicate-aisle',
    ]);
    expect(codes({ ...shop, foodIds: ['milch', 'milch'] }, storeSchema)).toEqual([
      'foodIds:duplicate-food',
    ]);
  });

  it('takes products (L3): none, some; refuses one named twice and a non-UUID', () => {
    expect(validate(storeSchema, shop).ok).toBe(true);
    expect(validate(storeSchema, { ...shop, productIds: [id(5), id(6)] }).ok).toBe(true);
    expect(codes({ ...shop, productIds: [id(5), id(5)] }, storeSchema)).toEqual([
      'productIds:duplicate-product',
    ]);
    expect(validate(storeSchema, { ...shop, productIds: ['spaghetti'] }).ok).toBe(false);
  });

  it('refuses an unknown aisle and an empty name', () => {
    expect(validate(storeSchema, { ...shop, aisleOrder: ['milchprodukte'] }).ok).toBe(false);
    expect(validate(storeSchema, { ...shop, name: ' ' }).ok).toBe(false);
  });

  it('lets a shopping event name a store', () => {
    const event = {
      id: id(2),
      listId: id(3),
      key: 'milch|volume',
      basedOn: null,
      status: 'planned',
      at: '2026-11-12T10:00:00.000Z',
    };
    expect(validate(shoppingEventSchema, event).ok).toBe(true);
    expect(validate(shoppingEventSchema, { ...event, storeId: id(1) }).ok).toBe(true);
    expect(validate(shoppingEventSchema, { ...event, storeId: 'markt' }).ok).toBe(false);
  });

  it('lets a bought event say toPantry false, and only that', () => {
    const event = {
      id: id(2),
      listId: id(3),
      key: 'milch|volume',
      basedOn: null,
      status: 'bought',
      at: '2026-11-12T10:00:00.000Z',
    };
    expect(validate(shoppingEventSchema, { ...event, toPantry: false }).ok).toBe(true);
    expect(validate(shoppingEventSchema, event).ok).toBe(true);
    expect(validate(shoppingEventSchema, { ...event, toPantry: true }).ok).toBe(false);
    expect(codes({ ...event, status: 'not-bought', toPantry: false }, shoppingEventSchema)).toEqual(
      ['toPantry:to-pantry-status'],
    );
  });
});

describe('shopping trip (T1)', () => {
  const trip = {
    id: id(9),
    date: '2026-11-28',
    time: '10:00',
    minutes: 60,
    repeatWeekly: true,
  };

  it('accepts a weekly trip with an end and skipped dates', () => {
    expect(
      validate(shoppingTripSchema, { ...trip, until: '2026-12-19', skip: ['2026-12-12'] }).ok,
    ).toBe(true);
  });

  it('refuses until before the first date and until without repeatWeekly', () => {
    expect(codes({ ...trip, until: '2026-11-27' }, shoppingTripSchema)).toEqual([
      'until:trip-until',
    ]);
    expect(
      codes({ ...trip, repeatWeekly: false, until: '2026-12-19' }, shoppingTripSchema),
    ).toEqual(['until:trip-until']);
  });

  it('reads settings without tripDefaults as 10:00 and 60 minutes', () => {
    const stored: Record<string, unknown> = { ...defaultSettings };
    delete stored['tripDefaults'];
    const result = validate(settingsSchema, stored);
    expect(result.ok && result.value.tripDefaults).toEqual({ time: '10:00', minutes: 60 });
  });

  it('reads settings without timeZone as Europe/Berlin', () => {
    const stored: Record<string, unknown> = { ...defaultSettings };
    delete stored['timeZone'];
    const result = validate(settingsSchema, stored);
    expect(result.ok && result.value.timeZone).toBe('Europe/Berlin');
  });
});

describe('special days (T3)', () => {
  it('refuses a day the month does not have', () => {
    expect(codes({ month: 2, day: 30 }, birthdaySchema)).toEqual([':birthday']);
    expect(validate(birthdaySchema, { month: 2, day: 29 }).ok).toBe(true);
  });

  it('reads settings without occasionTypes as the eight defaults', () => {
    const stored: Record<string, unknown> = { ...defaultSettings };
    delete stored['occasionTypes'];
    const result = validate(settingsSchema, stored);
    expect(result.ok && result.value.occasionTypes.map((t) => t.id)).toEqual([
      'geburtstag',
      'advent',
      'weihnachten',
      'ostern',
      'mitbringparty',
      'feier',
      'feiertag',
      'eigener',
    ]);
  });

  it('refuses an occasion that ends before it starts', () => {
    const occasion = {
      id: id(5),
      title: 'Feier',
      typeId: 'feier',
      date: '2026-12-12',
      endDate: '2026-12-11',
      repeat: 'once',
    };
    expect(codes(occasion, occasionSchema)).toEqual(['endDate:occasion-end']);
  });
});

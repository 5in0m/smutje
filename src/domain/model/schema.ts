// Schemas of all stored and exchanged data; the types are derived from them (ADR-003, ADR-008, ADR-010).
import { z } from 'zod';
import { defaultOccasionTypes } from './occasion-types.ts';
import { PACK_UNITS, UNIT_CODES } from './units.ts';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
export const idSchema = z.uuid();
export const slugSchema = z
  .string()
  .max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const localDateSchema = z.iso.date();
export const timestampSchema = z.iso.datetime();
export const unitSchema = z.enum(UNIT_CODES);
// Local time of day "HH:MM" (M1); a refine, not a regex, so that the finding is called `time` (like `ean-format`).
export const timeSchema = z
  .string()
  .refine((value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value), { error: 'time' });
// Who put a plan entry there: Smutje (`auto`) or the household; missing = `manual` (P9).
export const planOriginSchema = z.enum(['manual', 'auto']);
const minutes = z.number().int().min(0).max(10000);
const servings = z.number().int().min(1).max(100);
const amount = z.number().positive().max(100000);
const unique = (list: readonly unknown[]) => new Set(list).size === list.length;

export const ingredientSchema = z
  .strictObject({
    amount: amount.optional(),
    amountMax: amount.optional(),
    unit: unitSchema.optional(),
    name: text(1, 200),
    foodId: slugSchema.optional(),
    note: text(1, 200).optional(),
    group: text(1, 100).optional(),
  })
  .refine((i) => i.amountMax === undefined || (i.amount !== undefined && i.amountMax >= i.amount), {
    error: 'amount-range',
    path: ['amountMax'],
  });

export const recipeSourceSchema = z.strictObject({
  kind: z.enum(['link', 'mela', 'photo', 'text', 'editor', 'pdf']),
  url: z
    .string()
    .max(2000)
    .pipe(z.url({ protocol: /^https?$/ }))
    .optional(),
  key: text(1, 200).optional(),
});

export const recipeBasisSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('person') }),
  z.strictObject({
    kind: z.literal('fixed'),
    amount: z.number().positive().max(1000),
    unit: text(1, 40),
  }),
]);

export const REVIEW_CODES = [
  'unreadable',
  'uncertain',
  'missing',
  'duplicate',
  'basis',
  'ai-failed',
  'other',
] as const;
export const reviewNoteSchema = z.strictObject({
  path: z.string().max(200),
  code: z.enum(REVIEW_CODES),
  text: text(1, 500).optional(),
});

export const recipeDraftSchema = z.strictObject({
  title: text(1, 200),
  basis: recipeBasisSchema,
  sourceServings: servings.optional(),
  ingredients: z.array(ingredientSchema).max(200),
  steps: z.array(text(1, 5000)).max(100),
  prepMinutes: minutes.optional(),
  cookMinutes: minutes.optional(),
  totalMinutes: minutes.optional(),
  tags: z.array(text(1, 40)).max(30).refine(unique, { error: 'duplicate-tag' }),
  notes: text(1, 10000).optional(),
  // The household's own cooking notes, apart from `notes` so that a new import keeps them (N1, ADR-020).
  stepNotes: z
    .array(z.strictObject({ step: z.int().min(0).max(99), text: text(1, 2000) }))
    .max(100)
    .refine((list) => unique(list.map((note) => note.step)), { error: 'duplicate-step-note' })
    .optional(),
  kitchenNotes: text(1, 20000).optional(),
  spicesBasic: z.literal(false).optional(), // P38: missing = spices are basics (ADR-058)
  source: recipeSourceSchema,
  reviewNotes: z.array(reviewNoteSchema).max(50),
});
export const recipeStatusSchema = z.enum(['review', 'approved']);
export const recipeSchema = recipeDraftSchema
  .extend({ id: idSchema, status: recipeStatusSchema })
  .refine((recipe) => (recipe.stepNotes ?? []).every((note) => note.step < recipe.steps.length), {
    error: 'step-note-range',
    path: ['stepNotes'],
  });

export const pantryItemSchema = z.strictObject({
  id: idSchema,
  name: text(1, 200),
  foodId: slugSchema.optional(),
  amount: amount.optional(),
  unit: unitSchema.optional(),
  locationId: slugSchema,
  bestBefore: localDateSchema.optional(),
  staple: z.boolean().optional(), // Before V10: „Immer da“; read from old documents, never written, no effect (ADR-053).
  productId: idSchema.optional(),
  photoId: idSchema.optional(), // V7: document of kind `photo` (ADR-038)
  // V9: a leftover from „Gekocht“ has portions instead of an amount.
  leftover: z.strictObject({ recipeId: idSchema, portions: z.int().min(1).max(50) }).optional(),
});

/** What was thrown away, kept for a later evaluation (V9); amount or portions, as the item had. */
export const pantryWasteSchema = z.strictObject({
  id: idSchema,
  date: localDateSchema,
  name: text(1, 200),
  foodId: slugSchema.optional(),
  productId: idSchema.optional(),
  amount: amount.optional(),
  unit: unitSchema.optional(),
  portions: z.int().min(1).max(50).optional(),
});

/** What „Gekocht“ took: each pantry item as it was before, and the amount in its unit (E4). */
export const cookLogSchema = z.strictObject({
  takes: z.array(z.strictObject({ take: amount, item: pantryItemSchema })).max(500), // item: as before the take
  leftoverItemId: idSchema.optional(), // V9: the leftover item „Gekocht“ made
});

export const planEntrySchema = z
  .strictObject({
    id: idSchema,
    date: localDateSchema,
    mealId: slugSchema,
    recipeId: idSchema.optional(),
    text: text(1, 200).optional(),
    persons: servings,
    multiple: z.number().min(0.25).max(20).optional(),
    cooked: z.boolean(),
    cookLog: cookLogSchema.optional(),
    // M1: missing time and minutes come from the meal's window when the entry is created.
    time: timeSchema.optional(),
    minutes: z.int().min(5).max(600).optional(),
    personIds: z.array(idSchema).max(20).refine(unique, { error: 'duplicate-person' }).optional(), // missing = all persons
    origin: planOriginSchema.optional(),
    // M4: a leftover as a meal has `text` and `leftoverId`, never `recipeId` (P9).
    leftoverId: idSchema.optional(),
    // T4: cooked and taken along; `persons` then counts portions.
    takeAway: z.boolean().optional(),
    prepared: cookLogSchema.optional(), // J4: „Vorgekocht“: what it took and the dish it made (leftoverItemId); the entry stays cooked: false (ADR-064)
  })
  .refine((e) => e.recipeId !== undefined || e.text !== undefined, { error: 'recipe-or-text' });

// A shopping trip in the calendar: first date, time and minutes, weekly on request; missing title = „Einkauf“ (T1, P13).
export const shoppingTripSchema = z
  .strictObject({
    id: idSchema,
    date: localDateSchema, // first trip
    time: timeSchema,
    minutes: z.int().min(5).max(600),
    title: text(1, 80).optional(),
    repeatWeekly: z.boolean(),
    until: localDateSchema.optional(), // last possible trip, only with repeatWeekly
    skip: z.array(localDateSchema).max(100).refine(unique, { error: 'duplicate-date' }).optional(),
  })
  .refine((t) => t.until === undefined || (t.repeatWeekly && t.until >= t.date), {
    error: 'trip-until',
    path: ['until'],
  });
export const MAX_TRIPS = 200;

// Special days: birthdays at the person, own occasions, kinds of occasions with their recipe tags (T3, ADR-024).
export const REGIONS = [
  'BW',
  'BY',
  'BE',
  'BB',
  'HB',
  'HH',
  'HE',
  'MV',
  'NI',
  'NW',
  'RP',
  'SL',
  'SN',
  'ST',
  'SH',
  'TH',
] as const;
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const birthdaySchema = z
  .strictObject({
    month: z.int().min(1).max(12),
    day: z.int().min(1).max(31),
    year: z.int().min(1900).max(2100).optional(),
  })
  .refine((b) => b.day <= (MONTH_DAYS[b.month - 1] ?? 31), { error: 'birthday' });
export const occasionTypeSchema = z.strictObject({
  id: slugSchema,
  name: text(1, 40),
  tags: z.array(text(1, 40)).max(10), // tags of recipes that fit
  leadDays: z.int().min(0).max(60), // suggested this many days before the start
  match: z.array(text(1, 40)).max(10), // words in titles of outside events (T5), lower case
});
export const occasionSchema = z
  .strictObject({
    id: idSchema,
    title: text(1, 80),
    typeId: slugSchema,
    date: localDateSchema,
    endDate: localDateSchema.optional(),
    time: timeSchema.optional(),
    minutes: z.int().min(5).max(1440).optional(),
    repeat: z.enum(['once', 'yearly', 'weekly']),
    guests: z.int().min(1).max(200).optional(),
    note: text(1, 500).optional(),
  })
  .refine((o) => o.endDate === undefined || o.endDate >= o.date, {
    error: 'occasion-end',
    path: ['endDate'],
  });
export const MAX_OCCASIONS = 500;

// Products, packs, prices with history and purchases; money only in whole cents (ADR-012).
export const centsSchema = z.int().min(0).max(10_000_000);
// A refine, not a regex, so that the finding is called `ean-format`; the check digit comes with P15.
export const eanSchema = z
  .string()
  .refine((code) => /^\d{8,14}$/.test(code), { error: 'ean-format' });
export const packSchema = z
  .strictObject({ amount: z.number().positive().max(100_000), unit: unitSchema })
  .refine((p) => p.unit !== 'packung', { error: 'pack-unit', path: ['unit'] });
export const priceEntrySchema = z.strictObject({
  at: timestampSchema,
  by: idSchema,
  cents: centsSchema,
});
export const MAX_PRICES = 200;
export const MAX_EANS = 10;
export const productSchema = z.strictObject({
  id: idSchema,
  name: text(1, 200),
  foodId: slugSchema.optional(),
  eans: z.array(eanSchema).max(MAX_EANS).refine(unique, { error: 'duplicate-ean' }),
  pack: packSchema.optional(),
  packUnit: z.enum(PACK_UNITS).optional(), // missing = 'packung' (ADR-048)
  // History, newest last; the current price is the last entry.
  prices: z.array(priceEntrySchema).max(MAX_PRICES),
  // When fields were last taken from Open Food Facts (V6, ADR-027).
  lookup: z.strictObject({ at: timestampSchema, source: z.literal('off') }).optional(),
});
export const purchaseOriginSchema = z.enum(['shopping', 'basket', 'stock-in']);
export const purchaseSchema = z.strictObject({
  id: idSchema, // for purchases from the shopping list the `eventId` (E3)
  date: localDateSchema,
  name: text(1, 200),
  foodId: slugSchema.optional(),
  productId: idSchema.optional(),
  amount: amount,
  unit: unitSchema.optional(),
  packs: z.int().min(1).max(1000).optional(),
  totalCents: centsSchema.optional(), // total of the line when bought; missing = unknown
  origin: purchaseOriginSchema,
});

export const dietSchema = z.enum(['all', 'pescetarian', 'vegetarian', 'vegan']);

/** Groups a person can avoid as a whole (P40, ADR-059): EU allergens and intolerances block, cross-allergies only lower the score. */
export const ALLERGEN_CODES = [
  'gluten',
  'milch',
  'ei',
  'schalenfruechte',
  'erdnuss',
  'soja',
  'fisch',
  'krebstiere',
  'weichtiere',
  'sellerie',
  'senf',
  'sesam',
  'lupine',
  'sulfite',
  'laktose',
  'fruktose',
  'sorbit',
  'histamin',
  'birke',
  'beifuss',
  'latex',
] as const;
export type AllergenCode = (typeof ALLERGEN_CODES)[number];
export const SOFT_ALLERGENS: readonly AllergenCode[] = ['birke', 'beifuss', 'latex'];
export const allergenSchema = z.enum(ALLERGEN_CODES);
export const avoidGroupSchema = z.strictObject({
  group: allergenSchema,
  except: z.array(slugSchema).max(100).refine(unique, { error: 'duplicate-except' }),
});
export type AvoidGroup = z.infer<typeof avoidGroupSchema>;

export const personSchema = z.strictObject({
  id: idSchema,
  name: text(1, 60),
  diet: dietSchema,
  dislikes: z.array(slugSchema).max(100),
  intolerances: z.array(slugSchema).max(100),
  favorites: z.array(idSchema).max(500),
  birthday: birthdaySchema.optional(), // T3
  avoidGroups: z.array(avoidGroupSchema).max(21).optional(), // P40 (ADR-059)
  sex: z.enum(['f', 'm']).optional(),
  activity: z.enum(['low', 'mid', 'high']).optional(), // P40 (M13); never outside
});

/** What one person thinks of one recipe: stars and/or a minimum number of days between two meals (M2). */
export const MAX_RATINGS = 20000;
export const ratingSchema = z
  .strictObject({
    id: idSchema,
    personId: idSchema,
    recipeId: idSchema,
    stars: z.int().min(1).max(3).optional(),
    minDays: z.int().min(0).max(365).optional(),
  })
  .refine((r) => r.stars !== undefined || r.minDays !== undefined, { error: 'rating-empty' });

// Default order: a walk through a store, frozen food last (ADR-016); a store may have its own (ADR-014).
export const AISLES = [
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
] as const;
// The shopping list (Zettel) and the status events of its lines; the status is computed from the events (ADR-013, ADR-017).
export const LINE_STATUSES = ['planned', 'bought', 'not-bought', 'discarded'] as const;
/** Who wrote an event besides a device; T9 appends 'tasks'. */
export const SHOPPING_EVENT_VIA = ['basket', 'reminders', 'tasks'] as const;
export const shoppingLineSchema = z.strictObject({
  key: text(1, 120), // recognizes the line, see `lineKey`
  name: text(1, 200),
  foodId: slugSchema.optional(),
  amount: amount.optional(),
  unit: unitSchema.optional(),
  productId: idSchema.optional(),
  productName: text(1, 200).optional(),
  pack: packSchema.optional(),
  packs: z.int().min(1).max(1000).optional(),
  packUnit: z.enum(PACK_UNITS).optional(), // pack unit of the product; missing = 'packung' (ADR-048)
  unitPriceCents: centsSchema.optional(), // price per pack when the list was made
  aisle: z.enum(AISLES),
  inPantry: z.boolean(), // in the pantry in another unit that does not convert
  manual: z.boolean(),
  recipeIds: z.array(idSchema).max(50),
  keep: z.literal(true).optional(), // V10: refills the minimum (ADR-053)
  addedAt: timestampSchema.optional(), // only lines added by hand (E6); lines from the plan count with the list's `createdAt`
  openedAt: timestampSchema.optional(), // since when the line is open: new from the plan or open again (E18, ADR-074); missing = addedAt, then the list's createdAt
  // E22, ADR-075: what plan or minimum compute for the line; present = the amount of the line is an own one; only on lines with `manual: false`
  planAmount: z.strictObject({ amount: amount.optional(), unit: unitSchema.optional() }).optional(),
});
export const MAX_LINES = 500;
export const shoppingListSchema = z.strictObject({
  id: idSchema,
  createdAt: timestampSchema,
  from: localDateSchema,
  to: localDateSchema,
  lines: z.array(shoppingLineSchema).max(MAX_LINES),
});
export const shoppingEventBase = z.strictObject({
  id: z.uuid(), // eventId, from the device
  listId: idSchema,
  key: text(1, 120),
  basedOn: z.uuid().nullable(),
  resolves: z.array(z.uuid()).max(5).optional(), // closes further heads of a conflict
  status: z.enum(LINE_STATUSES),
  again: z.boolean().optional(), // only with `resolves` and `bought`: "both bought" (E3)
  at: timestampSchema, // the device's clock, only for display
  by: idSchema.optional(), // set by the server
  receivedAt: timestampSchema.optional(), // set by the server
  storeId: idSchema.nullable().optional(), // only with `planned`: "Anderswo planen"; null = no store (L1, L2, ADR-014, ADR-063)
  // Written by the server: a basket booked the line (V4, ADR-028), or a shortcut reported it checked in Reminders (T8, ADR-025).
  via: z.enum(SHOPPING_EVENT_VIA).optional(),
  toPantry: z.literal(false).optional(), // only with `bought`: bought, but not into the pantry (E8, ADR-046)
});
/** `toPantry` only goes with `bought`. A function, so that the device schema, which omits fields, can repeat it. */
export const toPantryRule = (event: { status: string; toPantry?: false | undefined }): boolean =>
  event.toPantry === undefined || event.status === 'bought';
export const shoppingEventSchema = shoppingEventBase.refine(toPantryRule, {
  error: 'to-pantry-status',
  path: ['toPantry'],
});

// A store with its own order of aisles and the foods and the products (L3, ADR-076) bought there („kaufe ich hier“, ADR-014).
export const MAX_STORES = 50;
export const storeSchema = z.strictObject({
  id: idSchema,
  name: text(1, 60),
  aisleOrder: z
    .array(z.enum(AISLES))
    .max(AISLES.length)
    .refine(unique, { error: 'duplicate-aisle' }),
  foodIds: z.array(slugSchema).max(2000).refine(unique, { error: 'duplicate-food' }),
  // L3, ADR-076: products bought here; missing = none
  productIds: z.array(idSchema).max(2000).refine(unique, { error: 'duplicate-product' }).optional(),
});

export const foodDietSchema = z.enum(['vegan', 'vegetarian', 'fish', 'meat']);
// Food groups after the DGE-Ernährungskreis; the rules of the week count dishes by them (P30, ADR-051).
export const FOOD_GROUPS = [
  'gemuese',
  'obst',
  'huelsenfruechte',
  'nuesse',
  'kartoffeln',
  'getreide',
  'vollkorn',
  'milch',
  'eier',
  'fisch',
  'fleisch',
  'wurst',
  'fette',
  'suesses',
  'getraenke',
  'wuerzen',
  'sonstiges',
] as const;
export type FoodGroup = (typeof FOOD_GROUPS)[number];
const ascending = (m: readonly number[]): boolean =>
  m.every((v, i) => i === 0 || v > (m[i - 1] ?? 0));
const months = z.array(z.number().int().min(1).max(12)).max(12);
/** „Darf nie leer sein“ with an optional minimum; unit = count unit of a pack counts closed packs only (V10, ADR-053). */
export const keepStockSchema = z
  .strictObject({
    min: z.number().positive().max(1000).optional(),
    unit: unitSchema.optional(),
  })
  .refine((k) => (k.min === undefined) === (k.unit === undefined), { error: 'keep-min-unit' });
export type WeekView = z.infer<typeof settingsSchema>['weekView'];
export type KeepStock = z.infer<typeof keepStockSchema>;

/** Count units that convert to grams over a food's measures (P38, ADR-057; zweig, blatt, stange K10, ADR-072). */
export const MEASURE_COUNT_UNITS = [
  'stueck',
  'zehe',
  'bund',
  'scheibe',
  'zweig',
  'blatt',
  'stange',
] as const;
export type MeasureCountUnit = (typeof MEASURE_COUNT_UNITS)[number];
/** Units a food may be bought in on the list (K10, ADR-073). */
export const BUY_UNITS = ['g', 'ml', ...MEASURE_COUNT_UNITS] as const;
const grams = z.number().min(0.1).max(5000);
const pieceName = z.string().trim().min(1).max(20);
export const foodMeasuresSchema = z.strictObject({
  gPerMl: z.number().min(0.1).max(3).optional(), // 1 ml weighs … g
  gPerUnit: z
    .strictObject({
      stueck: grams.optional(),
      zehe: grams.optional(),
      bund: grams.optional(),
      scheibe: grams.optional(),
      zweig: grams.optional(),
      blatt: grams.optional(),
      stange: grams.optional(),
    })
    .optional(), // 1 Stück / Zehe / … weighs … g
  bare: z.enum(MEASURE_COUNT_UNITS).optional(), // a number without unit means this (K11); missing = stueck
  buy: z.enum(BUY_UNITS).optional(), // the list sums in this unit where every need converts (K11)
  piece: z.strictObject({ one: pieceName, many: pieceName }).optional(), // „Knolle“ / „Knollen“ for stueck
});
export type FoodMeasures = z.infer<typeof foodMeasuresSchema>;

/** Own nutrients per 100 g of a food (M16, ADR-065); same keys as NutrientsPer100g. */
export const nutrientsSchema = z.strictObject({
  kcal: z.number().min(0).max(900),
  protein: z.number().min(0).max(100),
  fat: z.number().min(0).max(100),
  satFat: z.number().min(0).max(100),
  carbs: z.number().min(0).max(100),
  sugar: z.number().min(0).max(100),
  fiber: z.number().min(0).max(100),
  salt: z.number().min(0).max(100),
});

// Season is harvest in Germany; available is when shops usually have it, so the season lies inside (ADR-022).
export const foodSchema = z
  .strictObject({
    id: slugSchema,
    name: text(1, 60),
    synonyms: z.array(text(1, 60)).max(30),
    aisle: z.enum(AISLES),
    season: months.refine(ascending, { error: 'season-order' }),
    available: months.min(1).refine(ascending, { error: 'available-order' }),
    diet: foodDietSchema,
    // Normalized spellings the household corrected during import; separate from `synonyms` (ADR-031).
    learned: z
      .array(text(1, 60))
      .max(200)
      .refine(unique, { error: 'duplicate-learned' })
      .optional(),
    household: z.literal(true).optional(), // P29: a household article (Drogerie, Haushalt, Garten), never in recipes; missing = food (ADR-049)
    group: z.enum(FOOD_GROUPS).optional(), // P30: group after DGE; missing = foodGroupOf derives it (ADR-051)
    keep: keepStockSchema.optional(), // V10: „Darf nie leer sein“; missing = no minimum (ADR-053)
    locationId: slugSchema.optional(), // V10: where the household keeps it; missing = from the aisle (ADR-053)
    measures: foodMeasuresSchema.optional(), // P38: missing = defaults (measuresOf, ADR-057)
    allergens: z
      .array(allergenSchema)
      .max(21)
      .refine(unique, { error: 'duplicate-allergen' })
      .optional(), // P40: missing = allergensOf derives it from the defaults (ADR-059)
    nutrients: nutrientsSchema.optional(), // M16: own values, typed or estimated by the AI; win over the BLS (ADR-065)
    basic: z.boolean().optional(), // P38: spice the household always has; missing = from the aisle (gewuerze), ADR-058
  })
  .refine((f) => f.season.every((m) => f.available.includes(m)), {
    error: 'season-not-available',
    path: ['season'],
  });

const namedOption = z.strictObject({ id: slugSchema, name: text(1, 40) });
// A meal with whether Smutje plans it, its window, the latest time and the minutes to cook per weekday (M1).
export const mealSchema = z
  .strictObject({
    id: slugSchema,
    name: text(1, 40),
    planned: z.boolean().default(true),
    from: timeSchema.optional(),
    to: timeSchema.optional(),
    latest: timeSchema.optional(),
    cookMinutes: z.array(z.int().min(0).max(600)).length(7).optional(), // Mo … So; 0 = no cooking that day
  })
  .refine((m) => !m.from || !m.to || m.from <= m.to, { error: 'meal-window', path: ['to'] })
  .refine((m) => !m.to || !m.latest || m.to <= m.latest, {
    error: 'meal-latest',
    path: ['latest'],
  });
// Points of the reasons a recipe is suggested for, and distances in days (M3, ADR-018); defaults in `defaultPlanWeights`.
export const planWeightsSchema = z.strictObject({
  expiring: z.int().min(0).max(100), // per food that expires soon
  expiringMax: z.int().min(0).max(5),
  pantryShare: z.int().min(0).max(100), // times the share in the pantry
  seasonShare: z.int().min(0).max(100), // times the share in season
  favorite: z.int().min(0).max(100),
  stars3: z.int().min(0).max(100), // at a mean of 3; linear from 2
  dislike: z.int().min(0).max(100), // taken off per person
  tooSoon: z.int().min(0).max(100), // taken off
  leftover: z.int().min(0).max(100), // M4
  occasion: z.int().min(0).max(100), // special days with matching recipe tags (T4)
  minDays3: z.int().min(0).max(365),
  minDays2: z.int().min(0).max(365),
  minDaysNone: z.int().min(0).max(365),
  replanMove: z.int().min(0).max(100), // M5
  replanDrop: z.int().min(0).max(100), // M5
  replanExpires: z.int().min(0).max(100), // M5
  // Health rules (M8, ADR-051); each with a default, so stored weights without them stay valid.
  tooMuch: z.int().min(0).max(100).default(40), // taken off
  missing: z.int().min(0).max(100).default(25),
  vegShare: z.int().min(0).max(100).default(15), // times the share of vegetables
  wholegrain: z.int().min(0).max(100).default(10),
});
export const defaultPlanWeights: z.infer<typeof planWeightsSchema> = {
  expiring: 30,
  expiringMax: 2,
  pantryShare: 20,
  seasonShare: 15,
  favorite: 10,
  stars3: 20,
  dislike: 25,
  tooSoon: 30,
  leftover: 50,
  occasion: 30,
  minDays3: 1,
  minDays2: 14,
  minDaysNone: 7,
  replanMove: 1,
  replanDrop: 2,
  replanExpires: 5,
  tooMuch: 40,
  missing: 25,
  vegShare: 15,
  wholegrain: 10,
};
// Dishes per week after the DGE (M8, ADR-051); an ingredient counts from `minGrams` per person.
export const healthSettingsSchema = z
  .strictObject({
    on: z.boolean(),
    meatMax: z.int().min(0).max(14),
    fishMin: z.int().min(0).max(14),
    fishMax: z.int().min(0).max(14),
    legumesMin: z.int().min(0).max(14),
    minGrams: z.int().min(0).max(200),
  })
  .refine((h) => h.fishMin <= h.fishMax, { error: 'fish-range', path: ['fishMin'] });
export const defaultHealth: z.infer<typeof healthSettingsSchema> = {
  on: true,
  meatMax: 2,
  fishMin: 1,
  fishMax: 2,
  legumesMin: 1,
  minGrams: 30,
};
const uniqueIds = (list: readonly { id: string }[]) => unique(list.map((o) => o.id));
export const settingsSchema = z.strictObject({
  meals: z.array(mealSchema).min(1).max(6).refine(uniqueIds, { error: 'duplicate-id' }),
  weekStart: z.number().int().min(1).max(7),
  // Where the week view starts: today or on weekStart (W2).
  weekView: z.enum(['today', 'weekStart']).default('today'),
  soonDays: z.number().int().min(0).max(30),
  locations: z.array(namedOption).min(1).max(20).refine(uniqueIds, { error: 'duplicate-id' }),
  aiMonthlyBudgetEur: z.number().min(0).max(100),
  householdPersons: z.number().int().min(1).max(20),
  scaling: z.strictObject({
    linearUpTo: z.number().int().min(1).max(20),
    extraPersonFactor: z.number().min(0.1).max(1),
  }),
  // Normalized texts the import never matches to a food, e.g. "wasser"; stored sorted without duplicates (F2).
  ignoredTerms: z.array(text(1, 60)).max(200).optional(),
  // `.default` keeps stored settings without the field valid (K1, ADR-012).
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('EUR'),
  // Barcodes may be looked up at Open Food Facts, only on a tap; off by default (V6, ADR-027).
  openFoodFacts: z.boolean().default(false),
  // How many days a leftover from „Gekocht“ keeps (V9).
  leftoverDays: z.int().min(1).max(14).default(3),
  // How many days a prepared dish keeps in the freezer (J4, ADR-064).
  frozenDays: z.int().min(1).max(365).default(120),
  // Minutes assumed for a recipe without any time (M1).
  unknownRecipeMinutes: z.int().min(5).max(600).default(45),
  // Points of the suggestions (M3).
  planWeights: planWeightsSchema.default(defaultPlanWeights),
  // „Frag Smutje“ in the week plan; the AI plans only on a tap and only when this is on (M6, ADR-039).
  aiPlanning: z.boolean().default(false),
  // Health rules of the week (M8, ADR-051).
  health: healthSettingsSchema.default(defaultHealth),
  // Time and minutes of a new shopping trip (T1).
  tripDefaults: z
    .strictObject({ time: timeSchema, minutes: z.int().min(5).max(600) })
    .default({ time: '10:00', minutes: 60 }),
  // Time zone of the household: times in Smutje are local, outside they go as UTC (T2, ADR-023).
  timeZone: z.string().min(1).max(60).default('Europe/Berlin'),
  // Federal state for the holidays; missing = only the nationwide ones (T3, ADR-024).
  region: z.enum(REGIONS).optional(),
  // Kinds of occasions with recipe tags and lead days (T3, ADR-024).
  occasionTypes: z
    .array(occasionTypeSchema)
    .max(30)
    .refine(uniqueIds, { error: 'duplicate-id' })
    .default(defaultOccasionTypes),
  // What external AI assistants may read; missing = all on (Z3, ADR-036).
  assistant: z
    .strictObject({
      pantry: z.boolean(),
      plan: z.boolean(),
      shopping: z.boolean(),
      diet: z.boolean(),
    })
    .optional(),
});

export const recipeExchangeSchema = z.strictObject({
  format: z.literal('smutje.recipes'),
  version: z.union([z.literal(1), z.literal(2)]),
  recipes: z
    .array(
      recipeDraftSchema.extend({ id: idSchema.optional(), status: recipeStatusSchema.optional() }),
    )
    .max(5000),
});

export type Ingredient = z.infer<typeof ingredientSchema>;
export type RecipeSource = z.infer<typeof recipeSourceSchema>;
export type RecipeBasis = z.infer<typeof recipeBasisSchema>;
export type ReviewNote = z.infer<typeof reviewNoteSchema>;
export type ReviewCode = (typeof REVIEW_CODES)[number];
export type RecipeDraft = z.infer<typeof recipeDraftSchema>;
export type RecipeStatus = z.infer<typeof recipeStatusSchema>;
export type Recipe = z.infer<typeof recipeSchema>;
export type PlanEntry = z.infer<typeof planEntrySchema>;
export type PlanOrigin = z.infer<typeof planOriginSchema>;
export type ShoppingTrip = z.infer<typeof shoppingTripSchema>;
export type Meal = z.infer<typeof mealSchema>;
export type CookLog = z.infer<typeof cookLogSchema>;
export type PantryItem = z.infer<typeof pantryItemSchema>;
export type PantryWaste = z.infer<typeof pantryWasteSchema>;
export type Pack = z.infer<typeof packSchema>;
export type PriceEntry = z.infer<typeof priceEntrySchema>;
export type Product = z.infer<typeof productSchema>;
export type PurchaseOrigin = z.infer<typeof purchaseOriginSchema>;
export type Purchase = z.infer<typeof purchaseSchema>;
export type ShoppingLine = z.infer<typeof shoppingLineSchema>;
export type ShoppingList = z.infer<typeof shoppingListSchema>;
export type ShoppingEvent = z.infer<typeof shoppingEventSchema>;
export type Store = z.infer<typeof storeSchema>;
export type LineStatus = (typeof LINE_STATUSES)[number];
export type ShoppingEventVia = (typeof SHOPPING_EVENT_VIA)[number];
export type Diet = z.infer<typeof dietSchema>;
export type Person = z.infer<typeof personSchema>;
export type Region = (typeof REGIONS)[number];
export type Birthday = z.infer<typeof birthdaySchema>;
export type OccasionType = z.infer<typeof occasionTypeSchema>;
export type Occasion = z.infer<typeof occasionSchema>;
export type Rating = z.infer<typeof ratingSchema>;
export type Aisle = (typeof AISLES)[number];
export type FoodDiet = z.infer<typeof foodDietSchema>;
export type Food = z.infer<typeof foodSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type PlanWeights = z.infer<typeof planWeightsSchema>;
export type HealthSettings = z.infer<typeof healthSettingsSchema>;
export type RecipeExchange = z.infer<typeof recipeExchangeSchema>;

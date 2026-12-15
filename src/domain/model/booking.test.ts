// Tests booking sent shopping events with fixed data: once per line, idempotent, double purchase, packs, packs without fill, location, date (ADR-011, ADR-013, ADR-048).
import { describe, expect, it } from 'vitest';
import { planBooking } from './booking.ts';
import type {
  Food,
  PantryItem,
  Product,
  ShoppingEvent,
  ShoppingLine,
  ShoppingList,
} from './schema.ts';
import { defaultSettings } from './settings.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LIST = id(1);
const TODAY = '2026-11-23';

const spaghetti: ShoppingLine = {
  key: 'spaghetti|mass',
  name: 'Spaghetti',
  foodId: 'spaghetti',
  amount: 600,
  unit: 'g',
  productId: id(50),
  productName: 'Spaghetti Nr. 5',
  pack: { amount: 500, unit: 'g' },
  packs: 2,
  unitPriceCents: 199,
  aisle: 'trockenware',
  inPantry: false,
  manual: false,
  recipeIds: [],
};
const milk: ShoppingLine = {
  key: 'milch|volume',
  name: 'Milch',
  foodId: 'milch',
  amount: 1,
  unit: 'l',
  aisle: 'kuehlregal',
  inPantry: false,
  manual: false,
  recipeIds: [],
};
const salt: ShoppingLine = {
  key: 'name|salz|-',
  name: 'Salz',
  aisle: 'gewuerze',
  inPantry: false,
  manual: true,
  recipeIds: [],
};
const list: ShoppingList = {
  id: LIST,
  createdAt: '2026-11-22T10:00:00.000Z',
  from: '2026-11-23',
  to: '2026-11-29',
  lines: [milk, spaghetti, salt],
};

const event = (n: number, key: string, extra: Partial<ShoppingEvent> = {}): ShoppingEvent => ({
  id: id(n),
  listId: LIST,
  key,
  basedOn: null,
  status: 'bought',
  at: '2026-11-21T08:00:00.000Z',
  ...extra,
});

const book = (
  accepted: ShoppingEvent[],
  more: {
    eventsBefore?: ShoppingEvent[];
    existing?: string[];
    pantry?: PantryItem[];
    foods?: Food[];
    products?: Product[];
    list?: ShoppingList;
  } = {},
): ReturnType<typeof planBooking> =>
  planBooking({
    accepted,
    eventsBefore: more.eventsBefore ?? [],
    list: more.list ?? list,
    products: more.products ?? [],
    foods: more.foods ?? [],
    pantry: more.pantry ?? [],
    settings: defaultSettings,
    today: TODAY,
    existingPurchaseIds: new Set(more.existing ?? []),
  });

describe('planBooking', () => {
  it('books a product with fill in the fill, even when the line has no pack yet (ADR-071)', () => {
    const oldLine: ShoppingLine = {
      ...spaghetti,
      key: 'olivenoel|volume',
      name: 'Olivenöl',
      foodId: 'olivenoel',
      productId: id(60),
      packs: 1,
      packUnit: 'flasche',
      amount: 1,
    };
    delete oldLine.pack;
    delete oldLine.unit;
    const oil: Product = {
      id: id(60),
      name: 'Testöl',
      foodId: 'olivenoel',
      eans: [],
      packUnit: 'flasche',
      pack: { amount: 500, unit: 'ml' },
      prices: [],
    };
    const result = book([event(10, oldLine.key)], {
      list: { ...list, lines: [oldLine] },
      products: [oil],
    });
    expect(result.pantryItems[0]).toMatchObject({ productId: id(60), amount: 500, unit: 'ml' });
    expect(result.purchases[0]).toMatchObject({ amount: 1, unit: 'flasche' });
  });

  it('books a bought event as one purchase with the event id and one pantry item', () => {
    const result = book([event(10, 'milch|volume')]);
    expect(result.purchases).toEqual([
      {
        id: id(10),
        date: TODAY,
        name: 'Milch',
        foodId: 'milch',
        amount: 1,
        unit: 'l',
        origin: 'shopping',
      },
    ]);
    expect(result.pantryItems).toEqual([
      {
        name: 'Milch',
        foodId: 'milch',
        amount: 1,
        unit: 'l',
        locationId: 'kuehlschrank',
      },
    ]);
  });

  it('takes the date of the server, not the device clock', () => {
    expect(book([event(10, 'milch|volume')]).purchases[0]?.date).toBe(TODAY);
  });

  it('books nothing again when the purchase exists', () => {
    const e = event(10, 'milch|volume');
    expect(book([e], { existing: [id(10)] })).toEqual({
      bookings: [],
      purchases: [],
      pantryItems: [],
    });
  });

  it('books a double purchase in one batch only once, the first', () => {
    const result = book([event(10, 'milch|volume'), event(11, 'milch|volume')]);
    expect(result.purchases.map((p) => p.id)).toEqual([id(10)]);
  });

  it('books a double purchase in a later batch not at all', () => {
    const first = event(10, 'milch|volume');
    const result = book([event(11, 'milch|volume')], {
      eventsBefore: [first],
      existing: [id(10)],
    });
    expect(result.purchases).toEqual([]);
  });

  it('books a second purchase for a resolution with again', () => {
    const e1 = event(10, 'milch|volume');
    const e2 = event(11, 'milch|volume');
    const resolve = event(12, 'milch|volume', { basedOn: id(10), resolves: [id(11)], again: true });
    const result = book([resolve], { eventsBefore: [e1, e2], existing: [id(10)] });
    expect(result.purchases.map((p) => p.id)).toEqual([id(12)]);
    expect(result.bookings[0]?.again).toBe(true);
  });

  it('books nothing for „Nur einmal“', () => {
    const e1 = event(10, 'milch|volume');
    const e2 = event(11, 'milch|volume');
    const once = event(12, 'milch|volume', { basedOn: id(10), resolves: [id(11)] });
    expect(book([once], { eventsBefore: [e1, e2], existing: [id(10)] }).purchases).toEqual([]);
  });

  it('books whole packs with their price', () => {
    const result = book([event(10, 'spaghetti|mass')]);
    expect(result.purchases[0]).toEqual({
      id: id(10),
      date: TODAY,
      name: 'Spaghetti',
      foodId: 'spaghetti',
      productId: id(50),
      amount: 1000,
      unit: 'g',
      packs: 2,
      totalCents: 398,
      origin: 'shopping',
    });
    expect(result.pantryItems[0]).toMatchObject({
      amount: 1000,
      unit: 'g',
      productId: id(50),
      locationId: 'vorratsschrank',
    });
  });

  it('books packs of a product without fill in its count unit', () => {
    const chips: ShoppingLine = {
      key: 'testchips|packung',
      name: 'Testchips',
      foodId: 'testchips',
      amount: 2,
      unit: 'packung',
      productId: id(51),
      productName: 'Testchips',
      packs: 2,
      packUnit: 'tuete',
      aisle: 'snacks',
      inPantry: false,
      manual: false,
      recipeIds: [],
    };
    const result = planBooking({
      accepted: [event(10, chips.key)],
      eventsBefore: [],
      list: { ...list, lines: [chips] },
      products: [],
      foods: [],
      pantry: [],
      settings: defaultSettings,
      today: TODAY,
      existingPurchaseIds: new Set(),
    });
    expect(result.purchases[0]).toMatchObject({ amount: 2, unit: 'packung', packs: 2 });
    expect(result.pantryItems[0]).toMatchObject({ amount: 2, unit: 'packung', productId: id(51) });
  });

  it('books a line without amount as a purchase of 1 and a pantry item without amount', () => {
    const result = book([event(10, 'name|salz|-')]);
    expect(result.purchases[0]).toEqual({
      id: id(10),
      date: TODAY,
      name: 'Salz',
      amount: 1,
      origin: 'shopping',
    });
    expect(result.pantryItems[0]).toEqual({
      name: 'Salz',
      locationId: 'vorratsschrank',
    });
  });

  it('books nothing for other statuses and unknown lines', () => {
    const result = book([
      event(10, 'milch|volume', { status: 'not-bought' }),
      event(11, 'gibt-es-nicht|-'),
    ]);
    expect(result.purchases).toEqual([]);
  });

  it('never books an event the basket wrote (via basket)', () => {
    const result = book([event(20, milk.key, { via: 'basket' })]);
    expect(result.purchases).toEqual([]);
    expect(result.pantryItems).toEqual([]);
  });

  it('counts a line the basket ticked off as booked: a second bought in conflict books nothing', () => {
    const basketEvent = event(21, milk.key, { via: 'basket' });
    const result = book([event(22, milk.key)], { eventsBefore: [basketEvent] });
    expect(result.purchases).toEqual([]);
    const both = book([event(23, milk.key, { resolves: [id(22)], again: true })], {
      eventsBefore: [basketEvent, event(22, milk.key)],
    });
    expect(both.purchases.map((purchase) => purchase.id)).toEqual([id(23)]);
  });

  it('books a purchase but no pantry item for an event with toPantry false', () => {
    const result = book([event(10, 'milch|volume', { toPantry: false })]);
    expect(result.purchases.map((p) => p.id)).toEqual([id(10)]);
    expect(result.pantryItems).toEqual([]);
    expect(result.bookings.map((b) => b.toPantry)).toEqual([false]);
  });

  it('books nothing for a second event of the line after one with toPantry false', () => {
    const first = event(10, 'milch|volume', { toPantry: false });
    const result = book([event(11, 'milch|volume')], { eventsBefore: [first], existing: [id(10)] });
    expect(result.purchases).toEqual([]);
    expect(result.pantryItems).toEqual([]);
  });

  it('books purchase and pantry item with again and without toPantry after one with toPantry false', () => {
    const first = event(10, 'milch|volume', { toPantry: false });
    const result = book([event(11, 'milch|volume', { again: true })], {
      eventsBefore: [first],
      existing: [id(10)],
    });
    expect(result.purchases.map((p) => p.id)).toEqual([id(11)]);
    expect(result.pantryItems).toHaveLength(1);
  });

  it('books pantry items only for the events without toPantry false in one batch', () => {
    const result = book([event(10, 'milch|volume', { toPantry: false }), event(11, 'name|salz|-')]);
    expect(result.purchases).toHaveLength(2);
    expect(result.pantryItems.map((i) => i.name)).toEqual(['Salz']);
  });

  describe('unit of the pantry (K6)', () => {
    const cream: ShoppingLine = {
      key: 'sahne|volume',
      name: 'Sahne',
      foodId: 'sahne',
      amount: 200,
      unit: 'ml',
      aisle: 'kuehlregal',
      inPantry: false,
      manual: false,
      recipeIds: [],
    };
    const creamList: ShoppingList = { ...list, lines: [cream] };
    const creamFood = (measures?: Food['measures']): Food =>
      ({
        id: 'sahne',
        name: 'Sahne',
        aisle: 'kuehlregal',
        variants: [],
        ...(measures ? { measures } : {}),
      }) as unknown as Food;
    const held = (unit: PantryItem['unit'], amount: number, n = 60): PantryItem => ({
      id: id(n),
      name: 'Sahne',
      foodId: 'sahne',
      amount,
      unit,
      locationId: 'kuehlschrank',
    });
    const bookCream = (pantry: PantryItem[], food: Food): ReturnType<typeof planBooking> =>
      book([event(10, cream.key)], { list: creamList, pantry, foods: [food] });

    it('books 200 ml in g when the pantry holds cream in g', () => {
      const result = bookCream([held('g', 100)], creamFood({ gPerMl: 1 }));
      expect(result.pantryItems[0]).toMatchObject({ amount: 200, unit: 'g' });
      expect(result.purchases[0]).toMatchObject({ amount: 200, unit: 'ml' });
    });

    it('keeps ml without a pantry item of the food', () => {
      const result = bookCream([], creamFood({ gPerMl: 1 }));
      expect(result.pantryItems[0]).toMatchObject({ amount: 200, unit: 'ml' });
    });

    it('keeps ml when the units do not convert', () => {
      const plain: ShoppingLine = { ...cream, key: 'testcreme|volume', foodId: 'testcreme' };
      const result = book([event(10, plain.key)], {
        list: { ...list, lines: [plain] },
        pantry: [{ ...held('g', 100), foodId: 'testcreme' }],
        foods: [{ ...creamFood(), id: 'testcreme' }],
      });
      expect(result.pantryItems[0]).toMatchObject({ amount: 200, unit: 'ml' });
    });

    it('takes the first item by id and ignores items without an amount', () => {
      const noAmount: PantryItem = { ...held('g', 1, 59), amount: undefined };
      const result = bookCream(
        [held('g', 100, 62), held('kg', 1, 61), noAmount],
        creamFood({ gPerMl: 1 }),
      );
      expect(result.pantryItems[0]).toMatchObject({ amount: 0.2, unit: 'kg' });
    });
  });
});

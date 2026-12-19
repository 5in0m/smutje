// Tests the store functions: aisle order of a store, sorting, which stores have a food, the other store, the planned store of a line (ADR-014).
import { describe, expect, it } from 'vitest';
import { AISLES, type ShoppingEvent, type ShoppingLine, type Store } from './schema.ts';
import {
  aisleOrderOf,
  carryingStores,
  otherStore,
  plannedStoreId,
  sortLines,
  storeOfLine,
  storesFor,
} from './stores.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const line = (name: string, aisle: ShoppingLine['aisle'], foodId?: string): ShoppingLine => ({
  key: foodId === undefined ? `name|${name.toLowerCase()}|-` : `${foodId}|-`,
  name,
  ...(foodId === undefined ? {} : { foodId }),
  aisle,
  inPantry: false,
  manual: false,
  recipeIds: [],
});
const withProduct = (base: ShoppingLine, productId: string): ShoppingLine => ({
  ...base,
  productId,
});
const store = (n: number, name: string, extra: Partial<Store> = {}): Store => ({
  id: id(n),
  name,
  aisleOrder: [],
  foodIds: [],
  ...extra,
});

const lines = [
  line('Äpfel', 'obst', 'apfel'),
  line('Möhren', 'gemuese', 'moehre'),
  line('Reis', 'trockenware', 'reis'),
  line('Erbsen', 'tiefkuehl', 'erbsen'),
];

describe('aisleOrderOf', () => {
  it('puts the aisles of the store first, the others after them in the default order', () => {
    const order = aisleOrderOf(store(1, 'Markt', { aisleOrder: ['tiefkuehl', 'obst'] }));
    expect(order.slice(0, 3)).toEqual(['tiefkuehl', 'obst', 'gemuese']);
    expect([...order].sort()).toEqual([...AISLES].sort());
  });

  it('is the default order without a store', () => {
    expect(aisleOrderOf(undefined)).toEqual([...AISLES]);
  });
});

describe('sortLines', () => {
  it('sorts by the aisles of the store, not named ones in the default order', () => {
    const shop = store(1, 'Markt', { aisleOrder: ['gemuese', 'obst'] });
    expect(sortLines(lines, shop).map((l) => l.aisle)).toEqual([
      'gemuese',
      'obst',
      'trockenware',
      'tiefkuehl',
    ]);
  });

  it('sorts by the default order without a store', () => {
    expect(sortLines([...lines].reverse()).map((l) => l.aisle)).toEqual([
      'obst',
      'gemuese',
      'trockenware',
      'tiefkuehl',
    ]);
  });

  it('sorts inside an aisle by name (de), then key', () => {
    const same = [line('Zucchini', 'gemuese', 'zucchini'), line('Ähre', 'gemuese')];
    expect(sortLines(same, undefined).map((l) => l.name)).toEqual(['Ähre', 'Zucchini']);
    const twins = [line('Lauch', 'gemuese', 'b'), line('Lauch', 'gemuese', 'a')];
    expect(sortLines(twins).map((l) => l.key)).toEqual(['a|-', 'b|-']);
  });

  it('does not change the given list', () => {
    const before = [...lines].reverse();
    const copy = [...before];
    sortLines(before);
    expect(before).toEqual(copy);
  });
});

describe('storesFor and otherStore', () => {
  const stores = [
    store(3, 'Wochenmarkt', { foodIds: ['apfel', 'moehre'] }),
    store(2, 'Bioladen', { foodIds: ['apfel'] }),
    store(1, 'Supermarkt', { foodIds: ['reis', 'apfel'] }),
  ];

  it('names the stores that have the food, by name', () => {
    expect(storesFor('apfel', stores).map((s) => s.name)).toEqual([
      'Bioladen',
      'Supermarkt',
      'Wochenmarkt',
    ]);
    expect(storesFor('erbsen', stores)).toEqual([]);
  });

  it('takes the first other store by name', () => {
    const apple = line('Äpfel', 'obst', 'apfel');
    expect(otherStore(apple, id(2), stores)?.name).toBe('Supermarkt');
    expect(otherStore(apple, id(1), stores)?.name).toBe('Bioladen');
    expect(otherStore(apple, undefined, stores)?.name).toBe('Bioladen');
  });

  it('is undefined when no other store has the food or the line has none', () => {
    expect(otherStore(line('Reis', 'trockenware', 'reis'), id(1), stores)).toBeUndefined();
    expect(otherStore(line('Erbsen', 'tiefkuehl', 'erbsen'), undefined, stores)).toBeUndefined();
    expect(otherStore(line('Kerze', 'sonstiges'), undefined, stores)).toBeUndefined();
  });
});

describe('plannedStoreId', () => {
  const event = (
    n: number,
    basedOn: number | null,
    status: ShoppingEvent['status'],
    storeId?: string | null,
  ): ShoppingEvent => ({
    id: id(n),
    listId: id(99),
    key: 'apfel|-',
    basedOn: basedOn === null ? null : id(basedOn),
    status,
    at: `2026-11-12T10:00:0${String(n)}.000Z`,
    ...(storeId === undefined ? {} : { storeId }),
  });

  it('takes the store of the head, or the newest one before it', () => {
    const planned = event(1, null, 'planned', id(50));
    expect(plannedStoreId([planned], [planned])).toBe(id(50));
    const again = event(2, 1, 'planned', id(51));
    expect(plannedStoreId([planned, again], [again])).toBe(id(51));
    const bought = event(3, 2, 'bought');
    expect(plannedStoreId([planned, again, bought], [bought])).toBe(id(51));
  });

  it('is null when the newest choice is „Kein Laden“', () => {
    const planned = event(1, null, 'planned', id(50));
    const none = event(2, 1, 'planned', null);
    expect(plannedStoreId([planned, none], [none])).toBeNull();
    const bought = event(3, 2, 'bought');
    expect(plannedStoreId([planned, none, bought], [bought])).toBeNull();
  });

  it('is undefined without a store or in a conflict', () => {
    const bought = event(1, null, 'bought');
    expect(plannedStoreId([bought], [bought])).toBeUndefined();
    expect(plannedStoreId([], [])).toBeUndefined();
    const a = event(2, null, 'planned', id(50));
    const b = event(3, null, 'bought');
    expect(plannedStoreId([a, b], [a, b])).toBeUndefined();
  });
});

describe('storeOfLine', () => {
  const apple = line('Äpfel', 'obst', 'apfel');
  const stores = [
    store(1, 'Markt', { foodIds: ['apfel'] }),
    store(2, 'Bioladen', { foodIds: ['apfel'] }),
    store(3, 'Kiosk'),
  ];

  it('takes the own choice first', () => {
    expect(storeOfLine(apple, id(3), id(1), stores)?.name).toBe('Kiosk');
  });

  it('is undefined for „Kein Laden“', () => {
    expect(storeOfLine(apple, null, id(1), stores)).toBeUndefined();
  });

  it('takes the chosen store when it carries the food', () => {
    expect(storeOfLine(apple, undefined, id(1), stores)?.name).toBe('Markt');
  });

  it('else the first store by name that carries it', () => {
    expect(storeOfLine(apple, undefined, id(3), stores)?.name).toBe('Bioladen');
    expect(storeOfLine(apple, undefined, undefined, stores)?.name).toBe('Bioladen');
  });

  it('is undefined without food or when no store carries it', () => {
    expect(storeOfLine(line('Kerze', 'sonstiges'), undefined, id(1), stores)).toBeUndefined();
    expect(
      storeOfLine(line('Reis', 'trockenware', 'reis'), undefined, id(1), stores),
    ).toBeUndefined();
  });
});

describe('carryingStores (L3)', () => {
  const aldi = store(1, 'Aldi', { foodIds: ['spaghetti'] });
  const lidl = store(2, 'Lidl', { productIds: [id(50)] });
  const stores = [aldi, lidl];
  const pasta = line('Spaghetti', 'trockenware', 'spaghetti');

  it('takes the stores of the product before those of the food', () => {
    expect(carryingStores(withProduct(pasta, id(50)), stores)).toEqual([lidl]);
  });

  it('falls back to the food when the product has no store', () => {
    expect(carryingStores(withProduct(pasta, id(51)), stores)).toEqual([aldi]);
  });

  it('takes the food for a line without product', () => {
    expect(carryingStores(pasta, stores)).toEqual([aldi]);
  });

  it('takes the product for a line without food', () => {
    const noFood = withProduct(line('Nudeln', 'trockenware'), id(50));
    expect(carryingStores(noFood, stores)).toEqual([lidl]);
  });

  it('is empty for a line with neither', () => {
    expect(carryingStores(line('Kerze', 'haushalt'), stores)).toEqual([]);
  });

  it('lets storeOfLine skip the chosen store when only the product is elsewhere', () => {
    expect(storeOfLine(withProduct(pasta, id(50)), undefined, aldi.id, stores)?.name).toBe('Lidl');
  });
});

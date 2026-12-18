// Tests how the shopping list is shown: groups, amounts, prices, total, open lines, hints, persons (ADR-012, ADR-013).
import { describe, expect, it } from 'vitest';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import type { DeviceEvent } from '../domain/contract/shopping.ts';
import type { Aisle, Food, Product, ShoppingLine, Store } from '../domain/model/schema.ts';
import { shoppingSnapshot } from './local/store-contract.ts';
import { lineView, type LineView } from './offline/shopping-local.ts';
import {
  eventPerson,
  eventWho,
  groupByAisle,
  groupLines,
  lineAmountText,
  lineLabel,
  linePriceText,
  openCount,
  SHOPPING_SORTS,
  sendItems,
  splitArchived,
  splitNotBought,
  toBuyCount,
  suggestionPills,
  totalText,
  unavailable,
  withToPantry,
} from './shopping-view.ts';

const views = (): LineView[] => lineView(shoppingSnapshot(1), []);
const line = (key: string): ShoppingLine => {
  const found = views().find((view) => view.line.key === key)?.line;
  if (found === undefined) throw new Error(key);
  return found;
};
const PRODUCT: Product = {
  id: '00000000-0000-4000-8000-000000000051',
  name: 'Spaghetti 500 g',
  foodId: 'spaghetti',
  eans: [],
  pack: { amount: 500, unit: 'g' },
  prices: [
    { at: '2026-11-22T10:00:00.000Z', by: '00000000-0000-4000-8000-000000000002', cents: 249 },
  ],
};

describe('groupByAisle', () => {
  it('follows the aisle order and puts bought lines last in their aisle', () => {
    const extra: LineView = {
      ...(views()[1] as LineView),
      line: { ...line('spaghetti|mass'), key: 'reis|mass', name: 'Reis' },
      status: 'planned',
      heads: [],
    };
    const groups = groupByAisle([...views(), extra]);
    expect(groups.map((g) => g.aisle)).toEqual(['gemuese', 'trockenware', 'sonstiges']);
    expect(groups[1]?.views.map((v) => v.line.name)).toEqual(['Reis', 'Spaghetti']);
  });
  it('follows the aisle order of a store, the aisles it does not name after them (ADR-014)', () => {
    const store = {
      id: '00000000-0000-4000-8000-000000000071',
      name: 'Markt',
      aisleOrder: ['sonstiges' as const, 'trockenware' as const],
      foodIds: [],
    };
    expect(groupByAisle(views(), store).map((g) => g.aisle)).toEqual([
      'sonstiges',
      'trockenware',
      'gemuese',
    ]);
  });
});

/** A line view with only what the grouping looks at. */
const make = (
  name: string,
  status: LineView['status'] = 'planned',
  options: { unsent?: boolean; recipeIds?: string[]; addedAt?: string; aisle?: Aisle } = {},
): LineView => ({
  line: {
    ...line('zwiebel|stueck'),
    key: `${name.toLowerCase()}|-`,
    name,
    recipeIds: options.recipeIds ?? [],
    ...(options.addedAt === undefined ? {} : { addedAt: options.addedAt }),
    ...(options.aisle === undefined ? {} : { aisle: options.aisle }),
  },
  status,
  heads: [],
  unsent: options.unsent ?? false,
});
const CREATED = '2026-11-20T12:00:00.000Z';
const names = (views: readonly LineView[]): string[] => views.map((view) => view.line.name);

describe('splitArchived', () => {
  it('archives done lines that are sent, keeps the rest active in input order', () => {
    const input = [
      make('Brot', 'bought'),
      make('Milch', 'bought', { unsent: true }),
      make('Käse', 'discarded'),
      make('Eier', 'not-bought'),
      make('Salz', 'conflict'),
      make('Reis'),
    ];
    const { active, archived } = splitArchived(input);
    expect(names(archived)).toEqual(['Brot', 'Käse']);
    expect(names(active)).toEqual(['Milch', 'Eier', 'Salz', 'Reis']);
  });
});

describe('groupLines', () => {
  const recipes = new Map([
    ['00000000-0000-4000-8000-000000000101', 'Zwiebelkuchen'],
    ['00000000-0000-4000-8000-000000000102', 'Apfelstrudel'],
  ]);

  it('sorts A–Z in one group, umlauts next to their base letter', () => {
    const groups = groupLines(
      [make('Zucker'), make('Äpfel'), make('Apfelsaft'), make('Brot')],
      'alpha',
      undefined,
      recipes,
      CREATED,
    );
    expect(groups.map((g) => [g.id, g.title])).toEqual([['alpha', '']]);
    expect(names(groups[0]?.views ?? [])).toEqual(['Äpfel', 'Apfelsaft', 'Brot', 'Zucker']);
  });

  it('groups by the first recipe, unknown recipes named, free lines last', () => {
    const groups = groupLines(
      [
        make('Zwiebel', 'planned', { recipeIds: ['00000000-0000-4000-8000-000000000101'] }),
        make('Mehl', 'planned', {
          recipeIds: [
            '00000000-0000-4000-8000-000000000102',
            '00000000-0000-4000-8000-000000000101',
          ],
        }),
        make('Äpfel', 'planned', { recipeIds: ['00000000-0000-4000-8000-000000000102'] }),
        make('Kerzen'),
        make('Safran', 'planned', { recipeIds: ['00000000-0000-4000-8000-000000000199'] }),
      ],
      'recipe',
      undefined,
      recipes,
      CREATED,
    );
    expect(groups.map((g) => g.title)).toEqual([
      'Apfelstrudel',
      'Rezept nicht auf dem Gerät',
      'Zwiebelkuchen',
      'Frei aufgeschrieben',
    ]);
    expect(groups.map((g) => names(g.views))).toEqual([
      ['Äpfel', 'Mehl'],
      ['Safran'],
      ['Zwiebel'],
      ['Kerzen'],
    ]);
    expect(groups[3]?.id).toBe('free');
  });

  it('groups by aisle like groupByAisle and drops empty groups', () => {
    const groups = groupLines(views(), 'aisle', undefined, recipes, CREATED);
    expect(groups.map((g) => [g.id, g.title])).toEqual([
      ['gemuese', 'Gemüse'],
      ['trockenware', 'Trockenware'],
      ['sonstiges', 'Sonstiges'],
    ]);
    expect(groupLines([], 'recipe', undefined, recipes, CREATED)).toEqual([]);
  });

  it('puts the newest first, lines from the plan at the time of the list, then by name', () => {
    const groups = groupLines(
      [
        make('Brot'),
        make('Milch', 'planned', { addedAt: '2026-11-21T08:00:00.000Z' }),
        make('Apfel'),
        make('Kerzen', 'planned', { addedAt: '2026-11-22T08:00:00.000Z' }),
        make('Alt', 'planned', { addedAt: '2026-11-19T08:00:00.000Z' }),
      ],
      'added',
      undefined,
      recipes,
      CREATED,
    );
    expect(groups.map((g) => [g.id, g.title])).toEqual([['added', '']]);
    expect(names(groups[0]?.views ?? [])).toEqual(['Kerzen', 'Milch', 'Apfel', 'Brot', 'Alt']);
  });

  it('puts bought and dropped lines last in every group', () => {
    const input = [
      make('Brot', 'bought'),
      make('Apfel', 'discarded'),
      make('Zucker'),
      make('Eier'),
    ];
    for (const sort of SHOPPING_SORTS) {
      const [group] = groupLines(input, sort, undefined, recipes, CREATED);
      expect(
        names(group?.views ?? [])
          .slice(-2)
          .sort(),
      ).toEqual(['Apfel', 'Brot']);
    }
  });

  it('sorts the lines of each recipe in the aisle order, of the store if chosen (E9)', () => {
    const apfelstrudel = ['00000000-0000-4000-8000-000000000102'];
    const input = [
      make('Mehl', 'planned', { recipeIds: apfelstrudel, aisle: 'trockenware' }),
      make('Äpfel', 'planned', { recipeIds: apfelstrudel, aisle: 'obst' }),
      make('Butter', 'planned', { recipeIds: apfelstrudel, aisle: 'kuehlregal' }),
      make('Kerzen', 'planned', { aisle: 'haushalt' }),
      make('Zitrone', 'planned', { aisle: 'obst' }),
    ];
    const [strudel, free] = groupLines(input, 'recipe', undefined, recipes, CREATED);
    expect(names(strudel?.views ?? [])).toEqual(['Äpfel', 'Butter', 'Mehl']);
    expect(names(free?.views ?? [])).toEqual(['Zitrone', 'Kerzen']);

    const market: Store = {
      id: '00000000-0000-4000-8000-000000000301',
      name: 'Wochenmarkt',
      aisleOrder: ['trockenware', 'kuehlregal'],
      foodIds: [],
    };
    const [withStore] = groupLines(input, 'recipe', market, recipes, CREATED);
    expect(names(withStore?.views ?? [])).toEqual(['Mehl', 'Butter', 'Äpfel']);
  });

  it('puts a bought line last inside its recipe', () => {
    const apfelstrudel = ['00000000-0000-4000-8000-000000000102'];
    const input = [
      make('Butter', 'bought', { recipeIds: apfelstrudel, aisle: 'kuehlregal' }),
      make('Äpfel', 'planned', { recipeIds: apfelstrudel, aisle: 'obst' }),
      make('Mehl', 'planned', { recipeIds: apfelstrudel, aisle: 'trockenware' }),
    ];
    const [strudel] = groupLines(input, 'recipe', undefined, recipes, CREATED);
    expect(names(strudel?.views ?? [])).toEqual(['Äpfel', 'Mehl', 'Butter']);
  });
});

describe('groupLines by store (L2, ADR-063)', () => {
  const market: Store = {
    id: '00000000-0000-4000-8000-000000000311',
    name: 'Wochenmarkt',
    aisleOrder: ['obst'],
    foodIds: ['apfel', 'moehre'],
  };
  const bio: Store = {
    id: '00000000-0000-4000-8000-000000000312',
    name: 'Bioladen',
    aisleOrder: ['gemuese'],
    foodIds: ['moehre', 'hafer'],
  };
  const withFood = (name: string, foodId: string | undefined, aisle: Aisle): LineView => {
    const base = make(name, 'planned', { aisle });
    const line = { ...base.line };
    delete line.foodId;
    return { ...base, line: { ...line, ...(foodId === undefined ? {} : { foodId }) } };
  };

  it('gives the chosen store first, then the other by name, then „Überall“', () => {
    const input = [
      withFood('Kerzen', undefined, 'haushalt'),
      withFood('Hafer', 'hafer', 'trockenware'),
      withFood('Möhren', 'moehre', 'gemuese'),
      withFood('Äpfel', 'apfel', 'obst'),
    ];
    const groups = groupLines(input, 'store', market, new Map(), CREATED, [bio, market]);
    expect(groups.map((g) => [g.id, g.title])).toEqual([
      [`store:${market.id}`, 'Wochenmarkt'],
      [`store:${bio.id}`, 'Bioladen'],
      ['store:none', 'Überall'],
    ]);
    expect(groups.map((g) => names(g.views))).toEqual([['Äpfel', 'Möhren'], ['Hafer'], ['Kerzen']]);
  });

  it('sorts by the other stores by name when none is chosen and uses each store aisle order', () => {
    const input = [withFood('Äpfel', 'apfel', 'obst'), withFood('Möhren', 'moehre', 'gemuese')];
    const groups = groupLines(input, 'store', undefined, new Map(), CREATED, [market, bio]);
    expect(groups.map((g) => g.title)).toEqual(['Bioladen', 'Wochenmarkt']);
    expect(names(groups[0]?.views ?? [])).toEqual(['Möhren']);
  });

  it('follows the own choice, and „Kein Laden“ goes to „Überall“', () => {
    const chosenElsewhere = { ...withFood('Äpfel', 'apfel', 'obst'), storeId: bio.id };
    const none = { ...withFood('Möhren', 'moehre', 'gemuese'), storeId: null };
    const groups = groupLines([chosenElsewhere, none], 'store', market, new Map(), CREATED, [
      market,
      bio,
    ]);
    expect(groups.map((g) => [g.title, names(g.views)])).toEqual([
      ['Bioladen', ['Äpfel']],
      ['Überall', ['Möhren']],
    ]);
  });
});

describe('lineLabel', () => {
  it('joins name, amount, price and state, leaving empty parts out', () => {
    expect(lineLabel(make('Tomaten'), '500 g', '1,99 €')).toBe('Tomaten, 500 g, 1,99 €, offen');
    expect(lineLabel(make('Kerzen'), '', '')).toBe('Kerzen, offen');
    expect(lineLabel(make('Brot', 'bought', { unsent: true }), '1 Stück', '')).toBe(
      'Brot, 1 Stück, gekauft, ungesendet',
    );
  });
});

describe('lineAmountText', () => {
  it('shows packs with their total, else the amount, else nothing', () => {
    expect(lineAmountText(line('spaghetti|mass'))).toBe('2 Packungen (1 kg)');
    expect(lineAmountText({ ...line('spaghetti|mass'), packs: 1 })).toBe('1 Packung (500 g)');
    expect(lineAmountText(line('zwiebel|stueck'))).toBe('3 Stück');
    expect(lineAmountText(line('name|kerzen|-'))).toBe('');
  });

  it('names the piece of a food instead of Stück (K11)', () => {
    const garlic = { ...line('zwiebel|stueck'), foodId: 'knoblauch', amount: 2 };
    const foods: Food[] = [{ ...foodCatalog[0], id: 'knoblauch' } as Food];
    expect(lineAmountText(garlic, foods)).toBe('2 Knollen');
    expect(lineAmountText(garlic)).toBe('2 Stück');
  });

  it('names the pack unit, with the total only for a fill (ADR-048)', () => {
    const wine = {
      ...line('spaghetti|mass'),
      pack: { amount: 750, unit: 'ml' as const },
      packs: 2,
      packUnit: 'flasche' as const,
    };
    expect(lineAmountText(wine)).toBe('2 Flaschen (1,5 l)');
    expect(lineAmountText({ ...wine, packs: 1 })).toBe('1 Flasche (750 ml)');
    const chips = { ...line('zwiebel|stueck'), packs: 2, packUnit: 'tuete' as const };
    expect(lineAmountText(chips)).toBe('2 Tüten');
  });
});

describe('prices', () => {
  it('takes the current price of the product where the device knows it', () => {
    expect(linePriceText(line('spaghetti|mass'), [], 'EUR')).toBe('1,99\u00a0€');
    expect(linePriceText(line('spaghetti|mass'), [PRODUCT], 'EUR')).toBe('2,49\u00a0€');
    expect(linePriceText(line('zwiebel|stueck'), [PRODUCT], 'EUR')).toBe('');
  });

  it('sums packs times price and counts lines without one, leaving dropped lines out', () => {
    expect(totalText(views(), [], 'EUR')).toBe('ca. 3,98\u00a0€ (2 ohne Preis)');
    expect(totalText(views(), [PRODUCT], 'EUR')).toBe('ca. 4,98\u00a0€ (2 ohne Preis)');
    const dropped = views().map((v) =>
      v.line.name === 'Zwiebel' ? { ...v, status: 'discarded' as const } : v,
    );
    expect(totalText(dropped, [], 'EUR')).toBe('ca. 3,98\u00a0€ (1 ohne Preis)');
  });
});

describe('splitNotBought', () => {
  it('moves not-bought lines to their own list, sent or not, keeps input order', () => {
    const input = [
      make('Brot'),
      make('Eier', 'not-bought'),
      make('Salz', 'conflict'),
      make('Käse', 'not-bought', { unsent: true }),
    ];
    const { rest, notBought } = splitNotBought(input);
    expect(names(rest)).toEqual(['Brot', 'Salz']);
    expect(names(notBought)).toEqual(['Eier', 'Käse']);
  });
});

describe('toBuyCount', () => {
  it('counts planned and conflict lines, not bought ones no longer', () => {
    const input = [
      make('Brot'),
      make('Eier', 'not-bought'),
      make('Salz', 'conflict'),
      make('Milch', 'bought'),
    ];
    expect(toBuyCount(input)).toBe(2);
  });
});

describe('openCount', () => {
  it('still counts not-bought lines for a new list (ADR-013)', () => {
    const input = [
      make('Brot'),
      make('Eier', 'not-bought'),
      make('Salz', 'conflict'),
      make('Reis', 'not-bought', { unsent: true }),
    ];
    expect(openCount(input)).toBe(4);
  });

  it('counts planned, not bought and conflict lines', () => {
    expect(openCount(views())).toBe(2);
    const more = views().map((v) => ({ ...v, status: 'not-bought' as const }));
    expect(openCount(more)).toBe(3);
  });
});

describe('unavailable', () => {
  const zwiebel = foodCatalog.find((entry) => entry.id === 'zwiebel');
  if (zwiebel === undefined) throw new Error('zwiebel');
  const food = (available: number[]): Food[] => [{ ...zwiebel, available }];
  it('hints only for a known food outside its months', () => {
    expect(unavailable(line('zwiebel|stueck'), food([5, 6]), '2026-11-23')).toBe(true);
    expect(unavailable(line('zwiebel|stueck'), food([11]), '2026-11-23')).toBe(false);
    expect(unavailable(line('zwiebel|stueck'), [], '2026-11-23')).toBe(false);
    expect(unavailable(line('name|kerzen|-'), food([5]), '2026-11-23')).toBe(false);
  });
});

describe('eventPerson', () => {
  const people = [{ accountId: 'a', name: 'Crew' }];
  it('names the person, this device or a former account', () => {
    expect(eventPerson('a', people)).toBe('Crew');
    expect(eventPerson(undefined, people)).toBe('dieses Gerät');
    expect(eventPerson('b', people)).toBe('früheres Konto');
  });

  it('adds „über Erinnerungen“ for an event a shortcut reported (T8)', () => {
    expect(eventWho({ by: 'a', via: 'reminders' }, people)).toBe('Crew über Erinnerungen');
    expect(eventWho({ by: 'a', via: 'tasks' }, people)).toBe('Crew über Google Tasks');
    expect(eventWho({ by: 'a', via: 'basket' }, people)).toBe('Crew');
    expect(eventWho({}, people)).toBe('dieses Gerät');
  });
});

describe('suggestionPills', () => {
  it('says on the list, pack and price, aisle, and how often bought', () => {
    expect(
      suggestionPills({ kind: 'line', name: 'Salz', count: 0 }, foodCatalog, [], 'EUR'),
    ).toEqual(['auf der Liste']);
    expect(
      suggestionPills(
        { kind: 'product', name: 'Spaghetti 500 g', productId: PRODUCT.id, count: 4 },
        foodCatalog,
        [PRODUCT],
        'EUR',
      ),
    ).toEqual(['500 g · 2,49\u00a0€', '4× gekauft']);
    expect(
      suggestionPills(
        { kind: 'food', name: 'Tomate', foodId: 'tomate', count: 0 },
        foodCatalog,
        [],
        'EUR',
      ),
    ).toEqual(['Gemüse']);
    expect(
      suggestionPills({ kind: 'food', name: 'Klopapier', count: 2 }, foodCatalog, [], 'EUR'),
    ).toEqual(['Haushalt', '2× gekauft']);
  });
});

describe('send items (E8)', () => {
  const deviceEvent = (n: number, key: string, extra: Partial<DeviceEvent> = {}): DeviceEvent => ({
    id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
    listId: '00000000-0000-4000-8000-000000000041',
    key,
    basedOn: null,
    status: 'bought',
    at: '2026-11-23T11:00:00.000Z',
    ...extra,
  });

  it('lists only bought events in order, named by the line, else by the key', () => {
    const entries = [
      { pendingId: 'p1', event: deviceEvent(1, 'spaghetti|mass') },
      { pendingId: 'p2', event: deviceEvent(2, 'zwiebel|stueck', { status: 'not-bought' }) },
      { pendingId: 'p3', event: deviceEvent(3, 'unbekannt|-', { toPantry: false }) },
    ];
    expect(sendItems(entries, views())).toEqual([
      { pendingId: 'p1', name: 'Spaghetti', toPantry: true },
      { pendingId: 'p3', name: 'unbekannt|-', toPantry: false },
    ]);
  });

  it('turns toPantry off and on again to the same event', () => {
    const original = deviceEvent(1, 'spaghetti|mass');
    const off = withToPantry(original, false);
    expect(off).toEqual({ ...original, toPantry: false });
    expect(withToPantry(off, true)).toEqual(original);
    expect('toPantry' in withToPantry(off, true)).toBe(false);
  });
});

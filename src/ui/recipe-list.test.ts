// Tests search, filter and summary line of the recipe list, and the amounts of the view (ADR-010).
import { describe, expect, it } from 'vitest';
import type { RecipeSummaryResponse } from '../domain/contract/recipes.ts';
import type { Recipe } from '../domain/model/schema.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import {
  amountText,
  clampPersons,
  displayedIngredients,
  groupIngredients,
  stepMultiple,
} from './recipe-display.ts';
import {
  fansLabel,
  fansText,
  filterRecipes,
  isNoFilter,
  sameFilter,
  letterOf,
  NO_FILTER,
  readyDishes,
  readyLine,
  sortRecipes,
  summaryLine,
  toggleFilter,
  type ListContext,
} from './recipe-list.ts';

const summary = (
  title: string,
  extra: Partial<RecipeSummaryResponse> = {},
): RecipeSummaryResponse => ({
  id: '00000000-0000-4000-8000-000000000001',
  title,
  basis: { kind: 'person' },
  tags: [],
  status: 'approved',
  reviewNoteCount: 0,
  version: 1,
  ...extra,
});

const recipes = [
  summary('Linsensuppe', { tags: ['Suppe'] }),
  summary('Haferkekse', { status: 'review', reviewNoteCount: 2 }),
  summary('Ofengemüse', { tags: ['Ofen', 'SCHNELL'] }),
];
const titles = (list: RecipeSummaryResponse[]) => list.map((recipe) => recipe.title);
const all = (): boolean => true;

const ctx = (extra: Partial<ListContext> = {}): ListContext => ({
  planned: new Set(),
  seasonCount: new Map(),
  lastCooked: new Map(),
  fans: new Map(),
  ready: new Map(),
  ...extra,
});

describe('filterRecipes', () => {
  const none = ctx();
  const own = recipes.map((recipe, index) => ({ ...recipe, id: String(index) }));
  const only =
    (...ids: string[]) =>
    (id: string) =>
      ids.includes(id);

  it('keeps only the recipes the search matches', () => {
    expect(titles(filterRecipes(own, only('0'), NO_FILTER, none))).toEqual(['Linsensuppe']);
    expect(filterRecipes(own, only(), NO_FILTER, none)).toEqual([]);
    expect(filterRecipes(own, all, NO_FILTER, none)).toHaveLength(3);
  });

  it('shows only recipes in review with the filter', () => {
    const review = { ...NO_FILTER, review: true };
    expect(titles(filterRecipes(recipes, all, review, none))).toEqual(['Haferkekse']);
    expect(filterRecipes(own, only('0'), review, none)).toEqual([]);
  });

  it('needs every active filter to hold', () => {
    const own = recipes.map((recipe, index) => ({ ...recipe, id: String(index) }));
    const seasonal = ctx({
      seasonCount: new Map([
        ['1', 2],
        ['2', 1],
      ]),
    });
    const both = { ...NO_FILTER, review: true, season: true };
    expect(titles(filterRecipes(own, all, both, seasonal))).toEqual(['Haferkekse']);
    expect(titles(filterRecipes(own, all, { ...NO_FILTER, season: true }, seasonal))).toEqual([
      'Haferkekse',
      'Ofengemüse',
    ]);
  });

  it('splits planned from not planned', () => {
    const own = recipes.map((recipe, index) => ({ ...recipe, id: String(index) }));
    const context = ctx({ planned: new Set(['1']) });
    expect(titles(filterRecipes(own, all, { ...NO_FILTER, inPlan: true }, context))).toEqual([
      'Haferkekse',
    ]);
    expect(titles(filterRecipes(own, all, { ...NO_FILTER, notPlanned: true }, context))).toEqual([
      'Linsensuppe',
      'Ofengemüse',
    ]);
  });
});

describe('toggleFilter', () => {
  it('switches inPlan and notPlanned off against each other', () => {
    const inPlan = toggleFilter(NO_FILTER, 'inPlan');
    expect(inPlan.inPlan).toBe(true);
    const flipped = toggleFilter(inPlan, 'notPlanned');
    expect(flipped).toEqual({ ...NO_FILTER, notPlanned: true });
    expect(toggleFilter(flipped, 'notPlanned')).toEqual(NO_FILTER);
    expect(toggleFilter(inPlan, 'review')).toEqual({ ...NO_FILTER, inPlan: true, review: true });
  });

  it('compares filters by their switches', () => {
    expect(sameFilter(NO_FILTER, { ...NO_FILTER })).toBe(true);
    expect(sameFilter(NO_FILTER, { ...NO_FILTER, review: true })).toBe(false);
  });

  it('knows when nothing is on', () => {
    expect(isNoFilter(NO_FILTER)).toBe(true);
    expect(isNoFilter({ ...NO_FILTER, season: true })).toBe(false);
  });
});

describe('sortRecipes', () => {
  const own = [
    summary('Zucchinipfanne', { id: 'z' }),
    summary('Äpfel im Schlafrock', { id: 'a' }),
    summary('Brot', { id: 'b' }),
    summary('Curry', { id: 'c' }),
  ];

  it('sorts A–Z by German collation', () => {
    expect(titles(sortRecipes(own, 'alpha', ctx()))).toEqual([
      'Äpfel im Schlafrock',
      'Brot',
      'Curry',
      'Zucchinipfanne',
    ]);
  });

  it('puts never cooked first, then the oldest date', () => {
    const context = ctx({
      lastCooked: new Map([
        ['z', '2026-11-20'],
        ['b', '2026-10-01'],
      ]),
    });
    expect(titles(sortRecipes(own, 'longAgo', context))).toEqual([
      'Äpfel im Schlafrock',
      'Curry',
      'Brot',
      'Zucchinipfanne',
    ]);
  });

  it('puts more seasonal ingredients first', () => {
    const context = ctx({
      seasonCount: new Map([
        ['c', 3],
        ['z', 1],
      ]),
    });
    expect(titles(sortRecipes(own, 'season', context))).toEqual([
      'Curry',
      'Zucchinipfanne',
      'Äpfel im Schlafrock',
      'Brot',
    ]);
  });
});

it('takes the folded first letter for the headings', () => {
  expect(letterOf('Äpfel im Schlafrock')).toBe('A');
  expect(letterOf('7-Kräuter-Suppe')).toBe('#');
  expect(letterOf('öl')).toBe('O');
});

it('writes the summary line', () => {
  expect(summaryLine(summary('A', { totalMinutes: 30, tags: ['Suppe', 'schnell'] }))).toBe(
    'je Person · 30 Min. · Suppe, schnell',
  );
  expect(summaryLine(summary('B', { basis: { kind: 'fixed', amount: 24, unit: 'Stück' } }))).toBe(
    '24 Stück',
  );
});

const soup: Recipe = {
  id: '00000000-0000-4000-8000-000000000002',
  status: 'approved',
  title: 'Suppe',
  basis: { kind: 'person' },
  ingredients: [{ amount: 50, unit: 'g', name: 'Linsen' }, { name: 'Salz' }],
  steps: [],
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
};

describe('displayedIngredients', () => {
  const scaling = defaultSettings.scaling;

  it('counts each person from the 6th at 0.8', () => {
    expect(displayedIngredients(soup, scaling, 2, 1)[0]?.amount).toBe(100);
    expect(displayedIngredients(soup, scaling, 6, 1)[0]?.amount).toBe(290);
    expect(displayedIngredients(soup, scaling, 2, 1)[1]).toEqual({ name: 'Salz' });
  });

  it('multiplies fixed amounts', () => {
    const cake: Recipe = { ...soup, basis: { kind: 'fixed', amount: 1, unit: 'Blech' } };
    expect(displayedIngredients(cake, scaling, 2, 1.5)[0]?.amount).toBe(75);
    expect(displayedIngredients(cake, scaling, 2, 1)[0]?.amount).toBe(50);
  });
});

it('steps through the multiples and stays at the ends', () => {
  expect(stepMultiple(1, 1)).toBe(1.5);
  expect(stepMultiple(2, 1)).toBe(3);
  expect(stepMultiple(4, 1)).toBe(4);
  expect(stepMultiple(1, -1)).toBe(0.5);
  expect(stepMultiple(0.5, -1)).toBe(0.5);
  expect(stepMultiple(7, 1)).toBe(1.5);
});

it('writes amount and unit alone', () => {
  expect(amountText({ amount: 1, amountMax: 2, unit: 'el', name: 'Öl', note: 'mild' })).toBe(
    '1–2 EL',
  );
  expect(amountText({ amount: 2, name: 'Möhren' })).toBe('2');
  expect(amountText({ name: 'Salz' })).toBe('');
});

it('keeps persons between 1 and 100', () => {
  expect([clampPersons(0), clampPersons(5), clampPersons(101)]).toEqual([1, 5, 100]);
});

it('groups consecutive ingredients of one group', () => {
  const groups = groupIngredients([
    { name: 'a' },
    { name: 'b', group: 'Soße' },
    { name: 'c', group: 'Soße' },
    { name: 'd' },
  ]);
  expect(groups.map((group) => [group.name, group.items.length])).toEqual([
    [undefined, 1],
    ['Soße', 2],
    [undefined, 1],
  ]);
});

describe('favorites', () => {
  const anna = { id: 'a', name: 'Anna', heart: true, threeStars: false };
  const ben = { id: 'b', name: 'Ben', heart: false, threeStars: true };
  const both = { id: 'c', name: 'Carla', heart: true, threeStars: true };
  const own = [
    summary('Linsensuppe', { id: '00000000-0000-4000-8000-000000000001' }),
    summary('Ofengemüse', { id: '00000000-0000-4000-8000-000000000002' }),
  ];

  it('shows only recipes that somebody loves with the filter on', () => {
    const fans = new Map([['00000000-0000-4000-8000-000000000002', [anna]]]);
    expect(
      titles(filterRecipes(own, all, { ...NO_FILTER, favorites: true }, ctx({ fans }))),
    ).toEqual(['Ofengemüse']);
    expect(filterRecipes(own, all, { ...NO_FILTER, favorites: true }, ctx())).toEqual([]);
    expect(filterRecipes(own, all, NO_FILTER, ctx({ fans }))).toHaveLength(2);
  });

  it('counts the filter as a filter', () => {
    expect(isNoFilter({ ...NO_FILTER, favorites: true })).toBe(false);
    expect(sameFilter(NO_FILTER, { ...NO_FILTER, favorites: true })).toBe(false);
  });

  it('writes who loves a recipe: heart only, stars only, both', () => {
    expect(fansText([anna])).toBe('♥ Anna');
    expect(fansText([ben])).toBe('★★★ Ben');
    expect(fansText([both])).toBe('♥★★★ Carla');
    expect(fansText([anna, ben])).toBe('♥ Anna · ★★★ Ben');
  });

  it('says it in words for a screen reader', () => {
    expect(fansLabel([anna])).toBe('Lieblingsrezept von Anna');
    expect(fansLabel([ben])).toBe('Lieblingsessen von Ben');
    expect(fansLabel([both])).toBe('Lieblingsrezept und Lieblingsessen von Carla');
    expect(fansLabel([anna, ben])).toBe('Lieblingsrezept von Anna, Lieblingsessen von Ben');
  });
});

describe('„Sofort bereit“ (U27)', () => {
  const RECIPE = '00000000-0000-4000-8000-000000000002';
  const base = { name: 'Vorgekocht: Ofengemüse', locationId: 'tiefkuehler' };
  const item = (id: string, extra: Record<string, unknown>) =>
    ({ id: `00000000-0000-4000-8000-0000000001${id}`, ...base, ...extra }) as never;
  const places = [{ id: 'tiefkuehler', name: 'Tiefkühler' }];

  it('lists the dish that keeps shortest first and skips items without leftover', () => {
    const map = readyDishes(
      [
        item('01', { leftover: { recipeId: RECIPE, portions: 2 }, bestBefore: '2026-12-05' }),
        item('02', { leftover: { recipeId: RECIPE, portions: 3 }, bestBefore: '2026-12-01' }),
        item('03', { name: 'Butter' }),
      ],
      places,
    );
    expect(map.get(RECIPE)?.map((dish) => dish.bestBefore)).toEqual(['2026-12-01', '2026-12-05']);
    expect(map.size).toBe(1);
  });

  it('names the place, falls back to the id, and puts a dish without date last', () => {
    const map = readyDishes(
      [
        item('01', { leftover: { recipeId: RECIPE, portions: 1 } }),
        item('02', { leftover: { recipeId: RECIPE, portions: 4 }, bestBefore: '2027-04-02' }),
        item('03', { leftover: { recipeId: RECIPE, portions: 1 }, locationId: 'keller' }),
      ],
      places,
    );
    const dishes = map.get(RECIPE) ?? [];
    expect(dishes[0]).toEqual({
      portions: 4,
      locationName: 'Tiefkühler',
      bestBefore: '2027-04-02',
    });
    expect(dishes.map((dish) => dish.locationName)).toEqual(['Tiefkühler', 'Tiefkühler', 'keller']);
  });

  it('writes the line with portions, place and date', () => {
    expect(readyLine({ portions: 3, locationName: 'Tiefkühler', bestBefore: '2027-04-02' })).toBe(
      'Bereit: 3 Portionen im Tiefkühler, bis 02.04.2027',
    );
    expect(readyLine({ portions: 1, locationName: 'Kühlschrank' })).toBe(
      'Bereit: 1 Portion im Kühlschrank',
    );
  });

  it('filters to recipes with a dish and takes part in isNoFilter and sameFilter', () => {
    const own = [
      summary('Linsensuppe', { id: '00000000-0000-4000-8000-000000000001' }),
      summary('Ofengemüse', { id: RECIPE }),
    ];
    const ready = new Map([[RECIPE, [{ portions: 2, locationName: 'Kühlschrank' }]]]);
    const on = { ...NO_FILTER, ready: true };
    expect(titles(filterRecipes(own, all, on, ctx({ ready })))).toEqual(['Ofengemüse']);
    expect(filterRecipes(own, all, on, ctx())).toEqual([]);
    expect(isNoFilter(on)).toBe(false);
    expect(sameFilter(on, NO_FILTER)).toBe(false);
    expect(toggleFilter(NO_FILTER, 'ready').ready).toBe(true);
  });
});

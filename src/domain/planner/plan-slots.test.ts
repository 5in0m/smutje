// Tests „Planen lassen“ with invented foods, people, recipes and leftovers like step M3; today is 2026-11-21 (P9, ADR-019).
import { describe, expect, it } from 'vitest';
import type { Food, PantryItem, Person, Recipe } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import { planSlots, type PlanSlotsInput } from './plan-slots.ts';
import type { Slot } from './types.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const food = (foodId: string, name: string, season: number[], available: number[]): Food => ({
  id: foodId,
  name,
  synonyms: [],
  aisle: 'gemuese',
  season,
  available,
  diet: 'vegan',
});
const FOODS = new Map(
  [
    food('spinat', 'Spinat', [3, 4, 5, 9, 10], ALL),
    food('nudeln', 'Nudeln', [], ALL),
    food('kuerbis', 'Kürbis', [8, 9, 10, 11], [8, 9, 10, 11, 12]),
    food('zwiebel', 'Zwiebel', [], ALL),
    food('linsen', 'Linsen', [], ALL),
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

const recipe = (n: number, title: string, foodIds: string[]): Recipe => ({
  id: id(n),
  status: 'approved',
  title,
  basis: { kind: 'person' },
  ingredients: foodIds.map((foodId) => ({ foodId, name: foodId, amount: 100, unit: 'g' })),
  steps: ['Kochen.'],
  totalMinutes: 30,
  tags: [],
  source: { kind: 'editor' },
  reviewNotes: [],
});
const SPINATNUDELN = recipe(1, 'Spinatnudeln', ['spinat', 'nudeln']);
const KUERBISSUPPE = recipe(2, 'Kürbissuppe', ['kuerbis', 'zwiebel']);
const LINSENSUPPE = recipe(3, 'Linsensuppe', ['linsen', 'zwiebel']);
const spinach: PantryItem = {
  id: id(201),
  name: 'Spinat',
  foodId: 'spinat',
  amount: 300,
  unit: 'g',
  locationId: 'kuehlschrank',
  bestBefore: '2026-11-24',
  staple: false,
};
const leftover: PantryItem = {
  id: id(202),
  name: 'Rest von Linsensuppe',
  locationId: 'kuehlschrank',
  bestBefore: '2026-11-23',
  staple: false,
  leftover: { recipeId: LINSENSUPPE.id, portions: 2 },
};

const slot = (date: string): Slot => ({
  date,
  mealId: 'abend',
  personIds: [P1.id, P2.id],
  persons: 2,
});
const TUE = '2026-11-24';
const WED = '2026-11-25';

function input(over: Partial<PlanSlotsInput> = {}): PlanSlotsInput {
  return {
    slots: [slot(WED), slot(TUE)],
    recipes: [SPINATNUDELN, KUERBISSUPPE],
    people: [P1, P2],
    ratings: [],
    pantry: [spinach],
    products: [],
    foods: FOODS,
    plan: [],
    settings: defaultSettings,
    today: '2026-11-21',
    seed: 7,
    ...over,
  };
}
const adds = (result: ReturnType<typeof planSlots>) =>
  (result.proposal?.changes ?? []).flatMap((c) => (c.op === 'add' ? [c] : []));

describe('planSlots', () => {
  it('plans by date and uses the spinach before it expires', () => {
    const result = planSlots(input());
    expect(result.proposal?.source).toBe('planner');
    expect(adds(result).map((c) => [c.date, c.recipeId])).toEqual([
      [TUE, SPINATNUDELN.id],
      [WED, KUERBISSUPPE.id],
    ]);
    expect(adds(result)[0]?.reasons?.[0]).toEqual({
      code: 'expiring',
      points: 30,
      params: { food: 'Spinat' },
    });
    expect(adds(result)[0]).toMatchObject({ persons: 2, time: '18:00' });
    expect(adds(result)[0]?.personIds).toBeUndefined();
  });

  it('prefers the recipe that fits a special day near the place (T4)', () => {
    const cake = { ...KUERBISSUPPE, tags: ['kuchen'] };
    const near = {
      typeId: 'geburtstag',
      name: 'Geburtstag',
      tags: ['kuchen'],
      title: 'Geburtstag Anna',
      start: TUE,
      days: 0,
    };
    const result = planSlots(
      input({
        slots: [slot(TUE)],
        pantry: [],
        recipes: [SPINATNUDELN, cake],
        occasionsOf: () => [near],
      }),
    );
    expect(adds(result)[0]?.recipeId).toBe(cake.id);
    expect(adds(result)[0]?.reasons?.[0]?.code).toBe('occasion');
  });

  it('repeats the only recipe with the reason too-soon', () => {
    const result = planSlots(input({ recipes: [KUERBISSUPPE] }));
    expect(adds(result).map((c) => c.recipeId)).toEqual([KUERBISSUPPE.id, KUERBISSUPPE.id]);
    expect(adds(result)[1]?.reasons?.some((r) => r.code === 'too-soon')).toBe(true);
  });

  it('never repeats a recipe among three of equal worth', () => {
    const three = [1, 2, 3].map((n) => recipe(10 + n, `Brot ${String(n)}`, ['nudeln']));
    for (const seed of [0, 1, 2, 3, 99, 12345]) {
      const result = planSlots(
        input({
          recipes: three,
          pantry: [],
          seed,
          slots: [slot(TUE), slot(WED), slot('2026-11-26')],
        }),
      );
      expect(new Set(adds(result).map((c) => c.recipeId)).size).toBe(3);
    }
  });

  it('plans a leftover as a meal while it keeps', () => {
    const MON = '2026-11-23';
    const result = planSlots(input({ slots: [slot(MON)], pantry: [leftover] }));
    expect(adds(result)).toEqual([
      {
        op: 'add',
        date: MON,
        mealId: 'abend',
        text: 'Rest von Linsensuppe',
        leftoverId: leftover.id,
        persons: 2,
        reasons: [{ code: 'leftover', points: 80, params: { date: '2026-11-23' } }],
        time: '18:00',
      },
    ]);
    const later = planSlots(input({ slots: [slot(TUE)], pantry: [leftover] }));
    expect(adds(later)[0]?.leftoverId).toBeUndefined();
  });

  it('plans each leftover once and for at most its portions', () => {
    const one = { ...leftover, leftover: { recipeId: LINSENSUPPE.id, portions: 1 } };
    const result = planSlots(
      input({
        slots: [slot('2026-11-22'), slot('2026-11-23')],
        pantry: [one],
        recipes: [KUERBISSUPPE],
      }),
    );
    expect(adds(result).map((c) => [c.leftoverId, c.recipeId, c.persons])).toEqual([
      [one.id, undefined, 1],
      [undefined, KUERBISSUPPE.id, 2],
    ]);
  });

  it('names the persons only when not everyone eats', () => {
    const result = planSlots(input({ slots: [{ ...slot(TUE), personIds: [P1.id], persons: 1 }] }));
    expect(adds(result)[0]).toMatchObject({ personIds: [P1.id], persons: 1 });
  });

  it('drops a place without a candidate', () => {
    const result = planSlots(input({ recipes: [], slots: [slot(TUE)] }));
    expect(result.proposal).toBeUndefined();
    expect(result.dropped).toEqual([{ date: TUE, mealId: 'abend' }]);
  });

  it('gives the same result for the same seed', () => {
    const three = [1, 2, 3].map((n) => recipe(10 + n, `Brot ${String(n)}`, ['nudeln']));
    const run = () => planSlots(input({ recipes: three, pantry: [], seed: 42 }));
    expect(run()).toEqual(run());
  });
});

describe('planSlots with the health rules (M8)', () => {
  const meatFood: Food = {
    ...food('rindfleisch', 'Rindfleisch', [], ALL),
    aisle: 'fleisch',
    diet: 'meat',
  };
  const foods = new Map([
    ...FOODS,
    ['rindfleisch', meatFood],
    ['paprika', food('paprika', 'Paprika', [], ALL)],
  ]);
  const meaty = (n: number, title: string): Recipe => ({
    ...recipe(n, title, ['rindfleisch']),
    ingredients: [{ foodId: 'rindfleisch', name: 'rindfleisch', amount: 150, unit: 'g' }],
  });
  const GULASCH = meaty(31, 'Gulasch');
  const CURRY = meaty(32, 'Hähnchencurry');
  const SCHNITZEL = meaty(33, 'Schnitzel');
  const LINSENCURRY: Recipe = {
    ...recipe(34, 'Linsencurry', ['linsen']),
    ingredients: [{ foodId: 'linsen', name: 'linsen', amount: 80, unit: 'g' }],
  };
  const PFANNE = recipe(35, 'Gemüsepfanne', ['paprika', 'zwiebel']);
  const days = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'];
  const healthInput = (settings = defaultSettings) =>
    input({
      slots: days.map(slot),
      recipes: [GULASCH, CURRY, SCHNITZEL, LINSENCURRY, PFANNE],
      pantry: [],
      foods,
      settings,
      seed: 3,
    });
  const meatCount = (result: ReturnType<typeof planSlots>) =>
    adds(result).filter((c) => [GULASCH.id, CURRY.id, SCHNITZEL.id].includes(c.recipeId ?? ''))
      .length;

  it('plans at most two meat dishes and the lentils', () => {
    const result = planSlots(healthInput());
    expect(meatCount(result)).toBeLessThanOrEqual(2);
    expect(adds(result).map((c) => c.recipeId)).toContain(LINSENCURRY.id);
    expect(adds(result).find((c) => c.recipeId === LINSENCURRY.id)?.reasons).toContainEqual({
      code: 'legumes-missing',
      points: 25,
      params: { n: 0, min: 1 },
    });
  });

  it('without the rules no health reasons appear', () => {
    const off = { ...defaultSettings, health: { ...defaultSettings.health, on: false } };
    const result = planSlots(healthInput(off));
    const codes = adds(result).flatMap((c) => (c.reasons ?? []).map((r) => r.code));
    expect(
      codes.filter((c) => ['too-much-meat', 'legumes-missing', 'vegetables'].includes(c)),
    ).toEqual([]);
  });
});

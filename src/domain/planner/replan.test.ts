// Tests „Umplanen“ with the week of step M5: today is Saturday 2026-11-21, only dinner is planned (P9, ADR-019).
import { describe, expect, it } from 'vitest';
import type { PlanChange } from '../model/plan-proposal.ts';
import type { Food, PantryItem, PlanEntry, Recipe } from '../model/schema.ts';
import { defaultSettings } from '../model/settings.ts';
import { addDays } from '../model/week.ts';
import { replan, type ReplanInput, type ReplanVariant } from './replan.ts';

const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const food = (foodId: string, name: string): Food => ({
  id: foodId,
  name,
  synonyms: [],
  aisle: 'gemuese',
  season: [],
  available: ALL,
  diet: 'vegan',
});
const FOODS = new Map(
  [food('spinat', 'Spinat'), food('nudeln', 'Nudeln'), food('linsen', 'Linsen')].map((f) => [
    f.id,
    f,
  ]),
);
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
const LASAGNE = recipe(1, 'Lasagne', ['nudeln']);
const LINSENSUPPE = recipe(2, 'Linsensuppe', ['linsen']);
const CURRY = recipe(3, 'Curry', []);
const SPINATNUDELN = recipe(4, 'Spinatnudeln', ['spinat', 'nudeln']);
const spinach: PantryItem = {
  id: id(201),
  name: 'Spinat',
  foodId: 'spinat',
  amount: 300,
  unit: 'g',
  locationId: 'kuehlschrank',
  bestBefore: '2026-11-25',
  staple: false,
};

const MON = '2026-11-23';
const TUE = '2026-11-24';
const THU = '2026-11-26';
const SAT = '2026-11-28';
const entry = (n: number, date: string, r: Recipe, origin: 'auto' | 'manual'): PlanEntry => ({
  id: id(n),
  date,
  mealId: 'abend',
  recipeId: r.id,
  persons: 2,
  cooked: false,
  origin,
});
const lasagne = entry(11, MON, LASAGNE, 'auto');
const lentils = entry(12, TUE, LINSENSUPPE, 'auto');
const curry = entry(13, '2026-11-25', CURRY, 'manual');
const spinachFri = entry(15, '2026-11-27', SPINATNUDELN, 'auto');
const PLAN = [lasagne, lentils, curry, spinachFri];

function input(over: Partial<ReplanInput> = {}): ReplanInput {
  return {
    target: lasagne,
    replacement: null,
    plan: PLAN,
    recipes: [LASAGNE, LINSENSUPPE, CURRY, SPINATNUDELN],
    pantry: [spinach],
    foods: FOODS,
    settings: defaultSettings,
    today: '2026-11-21',
    seed: 7,
    ...over,
  };
}

/** `move <entry> <date>` and `remove <entry>`, without reasons. */
const steps = (variant: ReplanVariant | undefined): string[] =>
  (variant?.proposal.changes ?? []).map((c: PlanChange) =>
    c.op === 'add'
      ? `add ${c.date}`
      : c.op === 'move'
        ? `move ${c.entryId.slice(-2)} ${c.date}`
        : `remove ${c.entryId.slice(-2)}`,
  );

describe('replan', () => {
  it('does not move a prepared entry and does not use its slot as movable (J4)', () => {
    const ready = { ...lentils, prepared: { takes: [] } };
    const plan = [lasagne, ready, curry, spinachFri];
    const { variants } = replan(input({ plan }));
    for (const variant of variants) {
      expect(steps(variant).filter((s) => s.endsWith(ready.id.slice(-2)))).toEqual([]);
    }
  });

  it('moves the lasagne to Thursday first, then chain and drop in the order of the seed', () => {
    const { variants } = replan(input());
    expect(variants).toHaveLength(3);
    expect(variants[0]?.kind).toBe('move');
    expect(steps(variants[0])).toEqual([`move 11 ${THU}`]);
    expect(variants[0]?.cost).toBe(1);
    const rest = variants.slice(1);
    expect(rest.map((v) => v.cost)).toEqual([2, 2]);
    expect(rest.map((v) => v.kind).sort()).toEqual(['chain', 'drop']);
    expect(steps(rest.find((v) => v.kind === 'chain'))).toEqual([
      `move 11 ${TUE}`,
      `move 12 ${THU}`,
    ]);
    expect(steps(rest.find((v) => v.kind === 'drop'))).toEqual(['remove 11']);
    for (const variant of variants) expect(steps(variant).join()).not.toContain(' 13');
    expect(variants[0]?.proposal.source).toBe('planner');
  });

  it('orders chain and drop by the seed when they cost the same', () => {
    const orders = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
        replan(input({ seed }))
          .variants.map((v) => v.kind)
          .join(),
      ),
    );
    expect(orders).toEqual(new Set(['move,chain,drop', 'move,drop,chain']));
  });

  it('charges for spinach that expires before the new day', () => {
    const spinachTue = entry(14, TUE, SPINATNUDELN, 'auto');
    const { variants } = replan(input({ plan: [lasagne, spinachTue, curry, spinachFri] }));
    expect(variants.map((v) => [v.kind, v.cost])).toEqual([
      ['move', 1],
      ['drop', 2],
      ['chain', 7],
    ]);
    expect(steps(variants[2])).toEqual([`move 11 ${TUE}`, `move 14 ${THU}`]);
    const moved = variants[2]?.proposal.changes[1];
    expect(moved?.reasons).toEqual([
      { code: 'moved', points: -1, params: { title: 'Spinatnudeln', day: THU } },
      { code: 'expiring', points: -5, params: { food: 'Spinat', date: '2026-11-25' } },
    ]);
  });

  it('puts the replacement on Monday in every variant', () => {
    const { variants } = replan(input({ replacement: { text: 'Pizza essen gehen' } }));
    expect(variants).toHaveLength(3);
    for (const variant of variants) {
      expect(variant.proposal.changes[0]).toEqual({
        op: 'add',
        date: MON,
        mealId: 'abend',
        text: 'Pizza essen gehen',
        persons: 2,
        reasons: [{ code: 'replacement', points: 0, params: { title: 'Lasagne' } }],
      });
    }
    expect(variants[0]?.cost).toBe(1);
  });

  it('skips a Thursday planned by hand', () => {
    const thursday = { ...entry(16, THU, CURRY, 'manual'), text: 'Essen bei Oma' };
    const { variants } = replan(input({ plan: [...PLAN, thursday] }));
    expect(variants[0]?.kind).toBe('move');
    expect(steps(variants[0])).toEqual([`move 11 ${SAT}`]);
    expect(steps(variants.find((v) => v.kind === 'chain'))).toEqual([
      `move 11 ${TUE}`,
      `move 12 ${SAT}`,
    ]);
    for (const variant of variants) expect(steps(variant).join()).not.toContain(' 16');
  });

  it('drops the next entry of a chain when no place is free after it', () => {
    const full = Array.from({ length: 13 }, (_, i) =>
      entry(30 + i, addDays(TUE, i), LINSENSUPPE, 'auto'),
    );
    const { variants } = replan(input({ plan: [lasagne, ...full] }));
    expect(variants.map((v) => v.kind)).toEqual(['drop', 'chain']);
    expect(steps(variants[1])).toEqual([`move 11 ${TUE}`, 'remove 30']);
    expect(variants[1]?.cost).toBe(3);
  });

  it('only drops an entry without a recipe and keeps the leftover', () => {
    const rest: PlanEntry = { ...lasagne, recipeId: undefined, text: 'Rest von Curry' };
    delete rest.recipeId;
    const { variants } = replan(input({ target: { ...rest, leftoverId: id(202) } }));
    expect(variants.map((v) => v.kind)).toEqual(['drop']);
    expect(variants[0]?.proposal.changes[0]?.reasons?.[0]?.params).toEqual({
      title: 'Rest von Curry',
    });
  });

  it('gives the same variants for the same seed', () => {
    expect(replan(input({ seed: 99 }))).toEqual(replan(input({ seed: 99 })));
  });
});

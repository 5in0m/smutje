// Scores one recipe for one place in the plan: points with reasons, and blocks; pure, today is a parameter (P9, ADR-018, ADR-022, ADR-068).
import { avoidance } from '../foods/allergens.ts';
import { fitsDiet } from '../foods/diet.ts';
import { measuresOf } from '../foods/measures.ts';
import { stockUnitOf, unitOf } from '../ingredients/unit-of.ts';
import { inSeason, isAvailable } from '../foods/season.ts';
import { cookMinutesOn, recipeMinutes } from '../model/meal-time.ts';
import { convertFor } from '../model/measure.ts';
import { inFill } from '../model/package.ts';
import { daysUntil } from '../model/pantry.ts';
import { personFactor } from '../model/scale.ts';
import { skipsSpice } from '../model/spices.ts';
import type {
  Food,
  FoodMeasures,
  Ingredient,
  PantryItem,
  Person,
  Product,
} from '../model/schema.ts';
import { healthReasons, recipeHealth } from './health.ts';
import type { BlockCode, Reason, Score, ScoreInput } from './types.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name, 'de');

const normalizeTag = (tag: string): string => tag.trim().toLowerCase();

/** The first two names as `food` and `food2` (or `name`, `name2`); the interface joins them (P9). */
function names(key: string, list: readonly string[]): Record<string, string> {
  const [first, second] = list;
  return {
    ...(first === undefined ? {} : { [key]: first }),
    ...(second === undefined ? {} : { [`${key}2`]: second }),
  };
}

/**
 * Whether the pantry holds enough of a food for the ingredients that need it; an ingredient in the
 * count unit of a product with a fill counts in that fill, stock without fill in another unit is enough (ADR-048);
 * units convert over the food's measures (ADR-057).
 */
function enoughInPantry(
  ingredients: readonly Ingredient[],
  items: readonly PantryItem[],
  factor: number,
  products: readonly Product[],
  measures: FoodMeasures,
): boolean {
  if (items.length === 0) return false;
  if (ingredients.some((i) => i.amount === undefined)) return true;
  const needs = ingredients.map((i) =>
    inFill(
      { foodId: i.foodId, amount: (i.amount ?? 0) * factor, unit: unitOf(i, measures) },
      products,
    ),
  );
  const [first] = needs;
  if (first === undefined) return true;
  let need = 0;
  for (const ingredient of needs) {
    const amount = convertFor(ingredient.amount, ingredient.unit, first.unit, measures);
    if (amount === undefined) return true;
    need += amount;
  }
  let stock = 0;
  for (const item of items) {
    const amount =
      item.amount === undefined
        ? undefined
        : convertFor(item.amount, stockUnitOf(item, measures), first.unit, measures);
    // One item that cannot be compared is enough (P9).
    if (amount === undefined) return true;
    stock += amount;
  }
  return stock >= need - 1e-9;
}

/** The distance a person wants between two meals of the recipe: own `minDays`, else by 👍 or none (ADR-068). */
function minDaysOf(person: Person, input: ScoreInput): number {
  const w = input.settings.planWeights;
  const rating = input.ratings.find((r) => r.personId === person.id);
  if (rating?.minDays !== undefined) return rating.minDays;
  if (rating?.stars === 3) return w.minDays3;
  return w.minDaysNone;
}

/** Positive reasons first (most points first), then deductions (largest first), then hints. */
function orderReasons(reasons: Reason[]): Reason[] {
  const rank = (r: Reason): number => (r.points > 0 ? 0 : r.points < 0 ? 1 : 2);
  return reasons
    .map((reason, index) => ({ reason, index }))
    .sort(
      (a, b) =>
        rank(a.reason) - rank(b.reason) ||
        Math.abs(b.reason.points) - Math.abs(a.reason.points) ||
        a.index - b.index,
    )
    .map(({ reason }) => reason);
}

export function scoreRecipe(input: ScoreInput): Score {
  const { recipe, slot, people, settings, foods, pantry } = input;
  const w = settings.planWeights;
  const reasons: Reason[] = [];
  const blocks: BlockCode[] = [];
  const blockParams: Score['blockParams'] = {};
  const block = (code: BlockCode, params?: Record<string, string | number>): void => {
    if (blocks.includes(code)) return;
    blocks.push(code);
    if (params !== undefined) blockParams[code] = params;
  };

  const foodIds = [
    ...new Set(recipe.ingredients.flatMap((i) => (i.foodId === undefined ? [] : [i.foodId]))),
  ];
  const known: Food[] = foodIds.flatMap((id) => {
    const food = foods.get(id);
    return food === undefined ? [] : [food];
  });
  const inPantry = (id: string): PantryItem[] => pantry.filter((item) => item.foodId === id);

  // Hard blocks: intolerance and diet of anyone present.
  const intolerant = people.filter((p) =>
    known.some((f) => p.intolerances.includes(f.id) || avoidance(p, f) === 'hard'),
  );
  if (intolerant.length > 0)
    block(
      'intolerance',
      names(
        'name',
        intolerant.map((p) => p.name),
      ),
    );
  const wrongDiet = people.filter((p) => known.some((f) => !fitsDiet(f.diet, p.diet)));
  if (wrongDiet.length > 0)
    block(
      'diet',
      names(
        'name',
        wrongDiet.map((p) => p.name),
      ),
    );

  // Soft blocks: only when Smutje plans.
  const vetoed = people.filter((p) =>
    input.ratings.some((r) => r.personId === p.id && r.stars === 1),
  );
  if (vetoed.length > 0)
    block(
      'veto',
      names(
        'name',
        vetoed.map((p) => p.name),
      ),
    );

  const factor = recipe.basis.kind === 'fixed' ? 1 : personFactor(slot.persons, settings.scaling);
  const scarce = known.filter(
    (food) =>
      !isAvailable(food, slot.date) &&
      !skipsSpice(recipe, food) && // a basic spice never blocks (M9, ADR-058)
      !enoughInPantry(
        recipe.ingredients.filter((i) => i.foodId === food.id),
        inPantry(food.id),
        factor,
        input.products,
        measuresOf(food),
      ),
  );
  if (scarce.length > 0)
    block(
      'unavailable',
      names(
        'food',
        scarce.map((f) => f.name),
      ),
    );

  const minutes = recipeMinutes(recipe);
  const meal = settings.meals.find((m) => m.id === slot.mealId);
  const limit = meal === undefined ? undefined : cookMinutesOn(meal, slot.date);
  const needed = minutes ?? settings.unknownRecipeMinutes;
  if (limit !== undefined && (limit === 0 || needed > limit)) {
    block('too-long', { n: needed, m: limit });
  }
  if (recipe.basis.kind === 'fixed') block('fixed-basis');

  // Points.
  const expiring = known
    .flatMap((food) => {
      const dates = inPantry(food.id).flatMap((item) =>
        item.bestBefore !== undefined &&
        daysUntil(item.bestBefore, input.today) <= settings.soonDays &&
        item.bestBefore >= slot.date
          ? [item.bestBefore]
          : [],
      );
      return dates.length === 0 ? [] : [{ food, date: dates.sort(compareText)[0] ?? '' }];
    })
    .sort((a, b) => compareText(a.date, b.date) || byName(a.food, b.food))
    .slice(0, w.expiringMax);
  if (expiring.length > 0 && w.expiring > 0) {
    reasons.push({
      code: 'expiring',
      points: w.expiring * expiring.length,
      params: names(
        'food',
        expiring.map((e) => e.food.name),
      ),
    });
  }

  if (foodIds.length > 0) {
    const stocked = foodIds.filter((id) => inPantry(id).length > 0).length;
    const points = Math.round((w.pantryShare * stocked) / foodIds.length);
    if (points !== 0) {
      reasons.push({ code: 'pantry', points, params: { n: stocked, m: foodIds.length } });
    }
  }

  const withSeason = known.filter((food) => food.season.length > 0);
  if (withSeason.length > 0) {
    const ripe = withSeason.filter((food) => inSeason(food, slot.date)).sort(byName);
    const points = Math.round((w.seasonShare * ripe.length) / withSeason.length);
    if (points !== 0) {
      reasons.push({
        code: 'season',
        points,
        params: {
          ...names(
            'food',
            ripe.map((f) => f.name),
          ),
          n: ripe.length,
          m: withSeason.length,
        },
      });
    }
  }

  const fans = people.filter((p) => p.favorites.includes(recipe.id));
  if (fans.length > 0 && w.favorite > 0) {
    reasons.push({
      code: 'favorite',
      points: w.favorite,
      params: names(
        'name',
        fans.map((p) => p.name),
      ),
    });
  }

  // 👍 counts by the share of the people present; who gave 👎 is blocked above and not counted (ADR-068).
  const rated = (p: Person, stars: number): boolean =>
    input.ratings.some((r) => r.personId === p.id && r.stars === stars);
  const counted = people.filter((p) => !rated(p, 1));
  const thumbsUp = counted.filter((p) => rated(p, 3)).length;
  if (thumbsUp > 0) {
    const points = Math.round((w.stars3 * thumbsUp) / counted.length);
    if (points !== 0) {
      reasons.push({ code: 'stars', points, params: { count: thumbsUp, of: counted.length } });
    }
  }

  for (const person of people) {
    const disliked = known.filter(
      (f) => person.dislikes.includes(f.id) || avoidance(person, f) === 'soft',
    );
    if (disliked.length === 0 || w.dislike === 0) continue;
    reasons.push({
      code: 'dislike',
      points: -w.dislike,
      params: {
        name: person.name,
        ...names(
          'food',
          disliked.map((f) => f.name),
        ),
      },
    });
  }

  const distance = Math.max(0, ...people.map((p) => minDaysOf(p, input)));
  const gaps = input.lastDates.map((date) => Math.abs(daysUntil(date, slot.date)));
  const closest = gaps.length === 0 ? undefined : Math.min(...gaps);
  if (closest !== undefined && closest < distance && w.tooSoon > 0) {
    reasons.push({ code: 'too-soon', points: -w.tooSoon, params: { n: closest } });
  }

  const tags = new Set(recipe.tags.map(normalizeTag));
  const near = (input.occasions ?? []).find((o) =>
    o.tags.some((tag) => tags.has(normalizeTag(tag))),
  );
  if (near !== undefined && w.occasion > 0) {
    reasons.push({
      code: 'occasion',
      points: w.occasion,
      params: { name: near.name, title: near.title, days: near.days },
    });
  }

  if (minutes === undefined) reasons.push({ code: 'unknown-time', points: 0, params: {} });
  if (recipe.status === 'review') reasons.push({ code: 'review', points: 0, params: {} });
  if (input.week !== undefined) {
    const h = recipeHealth(recipe, foods, settings.health.minGrams);
    reasons.push(...healthReasons(h, input.week, settings));
  }

  const ordered = orderReasons(reasons);
  return {
    recipeId: recipe.id,
    points: ordered.reduce((sum, reason) => sum + reason.points, 0),
    reasons: ordered,
    blocks,
    blockParams,
  };
}

// Scaling of ingredient amounts to a number of persons, rounded for display (ARCHITECTURE.md §7, ADR-008, ADR-010).
import type { Ingredient, Settings } from './schema.ts';
import type { UnitCode } from './units.ts';

/** Rounds to a fraction with `Math.round(x * k) / k`; `1.125 / 0.05` would round wrongly (see PLAN, Fallen). */
const toFraction = (value: number, k: number): number => Math.round(value * k) / k;

export function roundAmount(value: number, unit: UnitCode | undefined): number {
  if (unit === 'g' || unit === 'ml') {
    const step = value < 10 ? 1 : value < 250 ? 5 : 10;
    return Math.round(value / step) * step;
  }
  if (unit === 'kg' || unit === 'l') return toFraction(value, 20);
  const rounded = value < 1 ? toFraction(value, 4) : toFraction(value, 2);
  return Math.max(rounded, 0.25);
}

function assertWholeNumber(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new RangeError(`${name} must be a whole number from 1 to 100`);
  }
}

/** Factor for `persons` persons: full up to `linearUpTo`, each further person counts `extraPersonFactor`. */
export function personFactor(persons: number, scaling: Settings['scaling']): number {
  assertWholeNumber(persons, 'persons');
  if (persons <= scaling.linearUpTo) return persons;
  const factor = scaling.linearUpTo + (persons - scaling.linearUpTo) * scaling.extraPersonFactor;
  return Math.round(factor * 100) / 100;
}

function mapAmounts(
  ingredients: readonly Ingredient[],
  change: (value: number, unit: UnitCode | undefined) => number,
): Ingredient[] {
  return ingredients.map((ingredient) => {
    const copy = { ...ingredient };
    if (copy.amount !== undefined) copy.amount = change(copy.amount, copy.unit);
    if (copy.amountMax !== undefined) copy.amountMax = change(copy.amountMax, copy.unit);
    return copy;
  });
}

/** For display: multiplies and rounds. For a fixed-size recipe, `factor` is the chosen multiple. */
export function scaleIngredients(ingredients: readonly Ingredient[], factor: number): Ingredient[] {
  if (!Number.isFinite(factor) || factor <= 0 || factor > 100) {
    throw new RangeError('factor must be greater than 0 and at most 100');
  }
  if (factor === 1) return mapAmounts(ingredients, (value) => value);
  return mapAmounts(ingredients, (value, unit) => roundAmount(value * factor, unit));
}

/** For storing per person: exact, not rounded. */
export function divideIngredients(
  ingredients: readonly Ingredient[],
  divisor: number,
): Ingredient[] {
  assertWholeNumber(divisor, 'divisor');
  return mapAmounts(ingredients, (value) => value / divisor);
}

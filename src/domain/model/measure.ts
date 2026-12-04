// Converting amounts between units with a food's measures: g ↔ ml and Stück, Zehe, Bund, Scheibe ↔ g (P38, ADR-057).
import type { FoodMeasures, MeasureCountUnit } from './schema.ts';
import { MEASURE_COUNT_UNITS } from './schema.ts';
import { convert, toBase, unitFamily, type UnitCode } from './units.ts';

const isMeasureCount = (unit: UnitCode): unit is MeasureCountUnit =>
  (MEASURE_COUNT_UNITS as readonly string[]).includes(unit);

/** Grams per one of `unit` with these measures, or undefined. */
function gramsPer(unit: UnitCode, measures: FoodMeasures): number | undefined {
  const family = unitFamily(unit);
  if (family === 'mass') return toBase(1, unit);
  if (family === 'volume') {
    return measures.gPerMl === undefined ? undefined : toBase(1, unit) * measures.gPerMl;
  }
  return isMeasureCount(unit) ? measures.gPerUnit?.[unit] : undefined;
}

/** `amount` from one unit to another: same family as `convert`, else over grams with the food's measures (ADR-057). */
export function convertFor(
  amount: number,
  from: UnitCode | undefined,
  to: UnitCode | undefined,
  measures: FoodMeasures,
): number | undefined {
  if (from === undefined || to === undefined) return from === to ? amount : undefined;
  const same = convert(amount, from, to);
  if (same !== undefined) return same;
  const source = gramsPer(from, measures);
  const target = gramsPer(to, measures);
  if (source === undefined || target === undefined) return undefined;
  return (amount * source) / target;
}

/** The base unit of a family: `g` for mass, `ml` for volume, else the unit itself. */
export function baseUnitOf(family: string, unit: UnitCode | undefined): UnitCode | undefined {
  if (family === 'mass') return 'g';
  if (family === 'volume') return 'ml';
  return unit;
}

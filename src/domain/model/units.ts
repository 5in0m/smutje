// Units of measure and conversion within a family, pack units of products (ARCHITECTURE.md §7, ADR-008, ADR-048);
// zweig, blatt, stange are count units (K10, ADR-072).

export const UNIT_CODES = [
  'g',
  'kg',
  'ml',
  'l',
  'tl',
  'el',
  'prise',
  'stueck',
  'bund',
  'zehe',
  'scheibe',
  'dose',
  'packung',
  'becher',
  'flasche',
  'tasse',
  'handvoll',
  'zweig',
  'blatt',
  'stange',
] as const;
export type UnitCode = (typeof UNIT_CODES)[number];
export type UnitFamily = 'mass' | 'volume' | 'count';

/** Factor to the base unit (grams, millilitres) for mass and volume units. */
const factors: Partial<Record<UnitCode, { family: 'mass' | 'volume'; factor: number }>> = {
  g: { family: 'mass', factor: 1 },
  kg: { family: 'mass', factor: 1000 },
  ml: { family: 'volume', factor: 1 },
  l: { family: 'volume', factor: 1000 },
  tl: { family: 'volume', factor: 5 },
  el: { family: 'volume', factor: 15 },
};

export function unitFamily(unit: UnitCode): UnitFamily {
  return factors[unit]?.family ?? 'count';
}

/** Amount in the base unit of its family: grams, millilitres; count units unchanged. */
export function toBase(amount: number, unit: UnitCode): number {
  return amount * (factors[unit]?.factor ?? 1);
}

/** Same family (mass or volume) or same unit, else undefined. */
export function convert(amount: number, from: UnitCode, to: UnitCode): number | undefined {
  if (from === to) return amount;
  const source = factors[from];
  const target = factors[to];
  if (source === undefined || target === undefined || source.family !== target.family) {
    return undefined;
  }
  return (amount * source.factor) / target.factor;
}

/** What one holds in the shop: only for products, never a recipe unit (ADR-048). */
export const PACK_UNITS = [
  'packung',
  'flasche',
  'dose',
  'glas',
  'tuete',
  'beutel',
  'becher',
  'schale',
  'netz',
  'kasten',
  'karton',
  'tube',
  'stueck',
] as const;
export type PackUnit = (typeof PACK_UNITS)[number];

const isUnitCode = (value: string): value is UnitCode =>
  (UNIT_CODES as readonly string[]).includes(value);

/** The count unit a stock without fill uses: the pack unit itself where it is a unit code, else `packung`. */
export function countUnitOf(packUnit: PackUnit): UnitCode {
  return isUnitCode(packUnit) ? packUnit : 'packung';
}

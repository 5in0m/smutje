// The pantry editor in packs: „Flaschen“ with −/+ and „Angebrochen, Rest“ instead of amount and unit, written back as
// one total amount in the unit of the item (ADR-048).
import { parseDecimal } from '../domain/model/decimal.ts';
import { formatAmount } from '../domain/ingredients/format-line.ts';
import { packUnitOf, stockView } from '../domain/model/package.ts';
import type { Pack, Product } from '../domain/model/schema.ts';
import { convert, countUnitOf, type UnitCode } from '../domain/model/units.ts';

export type PackMode =
  | { kind: 'fill'; unit: UnitCode; fill: Pack } // unit: of the item, the open rest is typed in it
  | { kind: 'count'; unit: UnitCode };

export interface PackState {
  mode: PackMode;
  packs: number;
  /** The open rest as typed, empty for none; only for `fill`. */
  open: string;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** The pack fields for a product and the amount of the form; an empty amount starts at 0 packs in the fill or count
 * unit; `undefined` without product or when the amount does not read in packs. A whole count in the product's pack
 * unit (or `packung`) reads as packs of the fill (1 flasche → one bottle, saved as 500 ml; ADR-071). */
export function packStateOf(
  amount: string,
  unit: UnitCode | '',
  product: Product | undefined,
): PackState | undefined {
  if (product === undefined) return undefined;
  const text = amount.trim();
  if (text === '') {
    const mode: PackMode =
      product.pack === undefined
        ? { kind: 'count', unit: countUnitOf(packUnitOf(product)) }
        : { kind: 'fill', unit: product.pack.unit, fill: product.pack };
    return { mode, packs: 0, open: '' };
  }
  const value = parseDecimal(text);
  if (value === undefined || unit === '') return undefined;
  const fill = product.pack;
  if (
    fill !== undefined &&
    Number.isInteger(value) &&
    unit !== fill.unit &&
    (unit === countUnitOf(packUnitOf(product)) || unit === 'packung')
  ) {
    return { mode: { kind: 'fill', unit: fill.unit, fill }, packs: value, open: '' };
  }
  const view = stockView({ amount: value, unit }, product);
  if (view === undefined) return undefined;
  if (view.kind === 'count') {
    if (!Number.isInteger(view.packs)) return undefined;
    return { mode: { kind: 'count', unit }, packs: view.packs, open: '' };
  }
  return {
    mode: { kind: 'fill', unit: view.unit, fill: view.fill },
    packs: view.packs,
    open: view.open === 0 ? '' : formatAmount(view.open),
  };
}

/** The open rest as a number; empty → 0; `undefined` when it does not read, is negative or not below one pack. */
export function openOf(state: PackState): number | undefined {
  const text = state.open.trim();
  if (text === '') return 0;
  const value = parseDecimal(text);
  if (value === undefined || state.mode.kind !== 'fill') return undefined;
  const size = convert(state.mode.fill.amount, state.mode.fill.unit, state.mode.unit);
  return size === undefined || value >= size ? undefined : value;
}

/** `packs × fill + open` in the unit of the item, as the amount field of the form takes it; `undefined` for a bad rest. */
export function amountOfPacks(state: PackState): { amount: string; unit: UnitCode } | undefined {
  const { mode } = state;
  if (mode.kind === 'count') return { amount: formatAmount(state.packs), unit: mode.unit };
  const open = openOf(state);
  const size = convert(mode.fill.amount, mode.fill.unit, mode.unit);
  if (open === undefined || size === undefined) return undefined;
  return { amount: formatAmount(round2(state.packs * size + open)), unit: mode.unit };
}

/** One pack more or fewer, never below 0. */
export function stepPacks(state: PackState, by: 1 | -1): PackState {
  return { ...state, packs: Math.max(0, state.packs + by) };
}

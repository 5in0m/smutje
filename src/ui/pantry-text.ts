// Pure helpers of "Als Text erfassen" in the pantry: rows of the preview, change of the food, commit body (ADR-031).
import type { PantryTextItem } from '../domain/contract/pantry.ts';
import { locationFor } from '../domain/model/pantry.ts';
import type { Food } from '../domain/model/schema.ts';
import type { UnitCode } from '../domain/model/units.ts';
import { showsBestBefore } from './pantry-form.ts';

export interface TextRow {
  selected: boolean;
  name: string;
  /** As typed; a decimal comma is allowed. */
  amount: string;
  unit: UnitCode | '';
  /** The chosen food; empty: none. */
  foodId: string;
  /** The food the preview proposed, to tell a correction from a first choice. */
  proposedFoodId: string;
  via: PantryTextItem['via'];
  locationId: string;
  bestBefore: string;
  inPantry?: string;
}

export function rowsOf(items: readonly PantryTextItem[]): TextRow[] {
  return items.map((item) => ({
    selected: true,
    name: item.name,
    amount: item.amount === undefined ? '' : String(item.amount).replace('.', ','),
    unit: item.unit ?? '',
    foodId: item.foodId ?? '',
    proposedFoodId: item.foodId ?? '',
    via: item.via,
    locationId: item.locationId,
    bestBefore: item.bestBefore ?? '',
    ...(item.inPantry === undefined ? {} : { inPantry: item.inPantry }),
  }));
}

/** A food chosen by hand: the origin is gone and the location follows its aisle. */
export function withFood(
  row: TextRow,
  foodId: string,
  foods: readonly Food[],
  locations: readonly { id: string }[],
): TextRow {
  const food = foods.find((f) => f.id === foodId);
  return { ...row, foodId, via: null, locationId: locationFor(food, locations) };
}

export const selectedCount = (rows: readonly TextRow[]): number =>
  rows.filter((row) => row.selected).length;

/** Only the ticked rows; a number that does not read goes as text, which the server refuses. */
export function textCommitBody(
  rows: readonly TextRow[],
  foods: readonly Pick<Food, 'id' | 'household'>[] = [],
): {
  items: Record<string, unknown>[];
  corrections: { text: string; foodId: string }[];
} {
  const ticked = rows.filter((row) => row.selected);
  const items = ticked.map((row) => {
    const item: Record<string, unknown> = { name: row.name.trim(), locationId: row.locationId };
    const amount = row.amount.trim();
    if (amount !== '') {
      const value = Number(amount.replace(',', '.'));
      item['amount'] = Number.isFinite(value) ? value : amount;
    }
    if (row.unit !== '') item['unit'] = row.unit;
    if (row.foodId !== '') item['foodId'] = row.foodId;
    if (
      row.bestBefore !== '' &&
      showsBestBefore(row.foodId === '' ? undefined : row.foodId, foods)
    ) {
      item['bestBefore'] = row.bestBefore;
    }
    return item;
  });
  const corrections = ticked.flatMap((row) =>
    row.foodId !== '' && row.foodId !== row.proposedFoodId && row.name.trim() !== ''
      ? [{ text: row.name.trim().slice(0, 200), foodId: row.foodId }]
      : [],
  );
  return { items, corrections };
}

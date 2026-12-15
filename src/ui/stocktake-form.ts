// Stocktake in the interface: rows with a tick, amount and date per pantry item become the request; progress per location lives in the tab only (ADR-012).
import type { BasketLine } from '../domain/model/basket.ts';
import type { Food, PantryItem } from '../domain/model/schema.ts';
import type { StocktakeRequest } from '../domain/model/stocktake.ts';
import { parseDecimal } from '../domain/model/decimal.ts';
import { showsBestBefore } from './pantry-form.ts';

export interface StocktakeRow {
  item: PantryItem;
  kept: boolean;
  /** As typed; a comma counts as decimal point. */
  amount: string;
  bestBefore: string;
}

/** Rows of the items of one location, none ticked. */
export function rowsOf(items: readonly PantryItem[], locationId: string): StocktakeRow[] {
  return items
    .filter((item) => item.locationId === locationId)
    .map((item) => ({
      item,
      kept: false,
      amount: item.amount === undefined ? '' : String(item.amount).replace('.', ','),
      bestBefore: item.bestBefore ?? '',
    }));
}

/** The request and the ids of ticked rows whose typed amount is no number above 0 (Q3); nothing may be sent while there are some. */
export interface StocktakeBody {
  request: StocktakeRequest;
  invalid: string[];
}

/** Ticked rows with the amount and date as typed (no date for household articles, D2). */
export function requestOf(
  locationId: string,
  rows: readonly StocktakeRow[],
  added: readonly BasketLine[],
  foods: readonly Pick<Food, 'id' | 'household'>[] = [],
): StocktakeBody {
  const invalid: string[] = [];
  const kept = rows
    .filter((row) => row.kept)
    .map((row) => {
      const value = parseDecimal(row.amount);
      if (row.amount.trim() !== '' && (value === undefined || value <= 0))
        invalid.push(row.item.id);
      const amount = value !== undefined && value > 0;
      return {
        id: row.item.id,
        ...(amount ? { amount: value } : {}),
        ...(amount && row.item.unit !== undefined ? { unit: row.item.unit } : {}),
        ...(row.bestBefore === '' || !showsBestBefore(row.item.foodId, foods)
          ? {}
          : { bestBefore: row.bestBefore }),
      };
    });
  return { request: { locationId, kept, added: [...added] }, invalid };
}

const KEY = 'smutje.stocktake.done';

/** Ids of the locations done in this tab; storage that is missing or broken counts as none. */
export function readDone(storage: Pick<Storage, 'getItem'> | undefined): string[] {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function writeDone(
  storage: Pick<Storage, 'setItem'> | undefined,
  done: readonly string[],
): void {
  try {
    storage?.setItem(KEY, JSON.stringify(done));
  } catch {
    // Progress is a convenience; without storage it starts again.
  }
}

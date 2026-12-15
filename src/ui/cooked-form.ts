// „Gekocht“ dialog: rows from the proposal with the names of the pantry items on the device, and the confirmed amounts (ARCHITECTURE.md §8, ADR-011).
import { parseDecimal } from '../domain/model/decimal.ts';
import type { CookingPreview } from '../domain/contract/cooking.ts';
import type { PantryItem, Settings } from '../domain/model/schema.ts';
import { preparedBestBefore } from '../domain/model/prepared.ts';
import type { UnitCode } from '../domain/model/units.ts';
import { de, fill } from './i18n/de.ts';
import { dayLabel } from './plan-form.ts';
import { amountText } from './recipe-display.ts';

export interface CookRow {
  ingredient: string;
  /** The pantry item to take from; without it the row only says what is missing. */
  pantryItemId?: string;
  itemName: string;
  /** The unit of the pantry item, the one the amount is typed in. */
  unit?: UnitCode;
  /** As typed, with a decimal comma. */
  take: string;
  short: string;
}

const decimal = (value: number): string => String(value).replace('.', ',');

/** One row per proposal line; the name of the pantry item comes from the device, else the ingredient. */
export function cookRows(lines: CookingPreview['lines'], pantry: readonly PantryItem[]): CookRow[] {
  return lines.map((line) => {
    const item = pantry.find((candidate) => candidate.id === line.pantryItemId);
    const short =
      line.shortBy === undefined
        ? ''
        : fill(de.cook.shortBy, {
            menge: amountText({
              amount: line.shortBy,
              name: '-',
              ...(line.unit === undefined ? {} : { unit: line.unit }),
            }),
          });
    const unit = item?.unit ?? line.unit;
    return {
      ingredient: line.ingredientName,
      ...(line.pantryItemId === undefined ? {} : { pantryItemId: line.pantryItemId }),
      itemName: item?.name ?? line.ingredientName,
      ...(unit === undefined ? {} : { unit }),
      take: line.take === undefined ? '' : decimal(line.take),
      short,
    };
  });
}

/**
 * The amounts to take, in the unit of each pantry item; empty or 0 takes nothing. `undefined` when
 * an amount is not a number from 0 to 100 000.
 */
export function takesOf(
  rows: readonly CookRow[],
): { pantryItemId: string; take: number }[] | undefined {
  const takes: { pantryItemId: string; take: number }[] = [];
  for (const row of rows) {
    if (row.pantryItemId === undefined) continue;
    const text = row.take.trim();
    if (text === '') continue;
    const value = parseDecimal(text);
    if (value === undefined || value > 100_000) return undefined;
    if (value > 0) takes.push({ pantryItemId: row.pantryItemId, take: value });
  }
  return takes;
}

/** The line naming ingredients without a food, or `''` when there is none. */
export function unmatchedText(names: readonly string[]): string {
  return names.length === 0 ? '' : fill(de.cook.unmatched, { namen: names.join(', ') });
}

/** True when the rows take nothing (none, or all empty or 0); an invalid amount is not nothing. */
export function takesNothing(rows: readonly CookRow[]): boolean {
  return takesOf(rows)?.length === 0;
}

/**
 * The portions to keep: `null` when „Rest aufheben“ is off, `undefined` when the text is not a whole
 * number from 1 to 50.
 */
export function leftoverPortionsOf(keep: boolean, text: string): number | null | undefined {
  if (!keep) return null;
  const value = Number(text.trim());
  return Number.isInteger(value) && value >= 1 && value <= 50 ? value : undefined;
}

/** Where „Gekocht“ comes from: a plan entry, or a recipe cooked off the plan for `date`/`mealId` (ADR-045). */
export type CookedSource =
  | { kind: 'entry'; entryId: string }
  | {
      kind: 'recipe';
      recipeId: string;
      persons: number;
      multiple?: number;
      date: string;
      mealId: string;
    };

/** The proposal's address; `only` = the ticked ingredients, missing = all. */
export function previewUrl(source: CookedSource, only?: readonly number[]): string {
  const query = new URLSearchParams();
  let path: string;
  if (source.kind === 'entry') {
    path = `/api/plan/${encodeURIComponent(source.entryId)}/cooking`;
  } else {
    path = `/api/recipes/${encodeURIComponent(source.recipeId)}/cooking`;
    query.set('personen', String(source.persons));
    if (source.multiple !== undefined) query.set('vielfaches', String(source.multiple));
  }
  if (only !== undefined) query.set('zutaten', [...only].sort((a, b) => a - b).join(','));
  // Commas stay readable; the server splits on them.
  const search = query.toString().replaceAll('%2C', ',');
  return search === '' ? path : `${path}?${search}`;
}

/** The address that books „Gekocht“. */
export function cookedPath(source: CookedSource): string {
  return source.kind === 'entry'
    ? `/api/plan/${encodeURIComponent(source.entryId)}/cooked`
    : `/api/recipes/${encodeURIComponent(source.recipeId)}/cooked`;
}

/** The line naming the ingredients left unticked, or `''` when all are ticked. */
export function notCheckedText(names: readonly string[]): string {
  return names.length === 0 ? '' : fill(de.cook.notChecked, { namen: names.join(', ') });
}

/** What the dialog books: „Gekocht und gegessen“, or „Vorgekocht“ (J5, ADR-064). */
export type CookMode = 'eaten' | 'prepared';

/** The address that books „Vorgekocht“. */
export function preparedPath(source: CookedSource): string {
  return source.kind === 'entry'
    ? `/api/plan/${encodeURIComponent(source.entryId)}/prepared`
    : `/api/recipes/${encodeURIComponent(source.recipeId)}/prepared`;
}

/** The day label ends with a dot („16.11.“); where the sentence adds its own, one is enough. */
const noFinalDot = (label: string): string => label.replace(/\.$/, '');

/**
 * How long the prepared dish keeps in this place; a warning when it keeps less than until the day it
 * is planned for (`today` and `planDate` are `YYYY-MM-DD`).
 */
export function keepsHint(
  today: string,
  planDate: string,
  locationId: string,
  locationName: string,
  settings: Pick<Settings, 'leftoverDays' | 'frozenDays'>,
): string {
  const until = preparedBestBefore(today, locationId, settings);
  if (until < planDate) {
    return fill(de.cook.keepsTooShort, {
      ort: locationName,
      datum: dayLabel(until),
      tag: noFinalDot(dayLabel(planDate)),
    });
  }
  return fill(de.cook.keepsUntil, { datum: noFinalDot(dayLabel(until)) });
}

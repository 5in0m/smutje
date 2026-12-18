// Pantry list and editor: search, expiry label, amount, quick dates, form fields and findings (ARCHITECTURE.md §8, ADR-011, ADR-012).
import { parseDecimal } from '../domain/model/decimal.ts';
import type { PieceName } from '../domain/ingredients/format-line.ts';
import { daysUntil, expiryState } from '../domain/model/pantry.ts';
import { isHousehold } from '../domain/foods/household.ts';
import type { Food, PantryItem } from '../domain/model/schema.ts';
import type { UnitCode } from '../domain/model/units.ts';
import { de, fill } from './i18n/de.ts';
import { amountText } from './recipe-display.ts';
import { findingText, type Finding } from './recipe-form.ts';

/** Name contains the query, ignoring case; an empty query matches everything. */
export function filterPantry(items: readonly PantryItem[], query: string): PantryItem[] {
  const wanted = query.trim().toLocaleLowerCase('de');
  if (wanted === '') return [...items];
  return items.filter((item) => item.name.toLocaleLowerCase('de').includes(wanted));
}

/** The pill text for expired and soon; empty otherwise. */
export function expiryLabel(item: PantryItem, today: string, soonDays: number): string {
  const state = expiryState(item.bestBefore, today, soonDays);
  if (item.bestBefore === undefined || (state !== 'expired' && state !== 'soon')) return '';
  const days = daysUntil(item.bestBefore, today);
  if (state === 'expired') {
    return days === -1 ? de.pantry.expiredOne : fill(de.pantry.expiredMany, { n: -days });
  }
  if (days === 0) return de.pantry.soonToday;
  return days === 1 ? de.pantry.soonTomorrow : fill(de.pantry.soonMany, { n: days });
}

/** "1 Portion" or "3 Portionen" (V9). */
export function portionsText(n: number): string {
  return n === 1 ? de.pantry.portionsOne : fill(de.pantry.portions, { n });
}

/** "500 g", "2 Stück" (with `piece` „2 Knollen“), "3 Portionen" for a leftover, or "Menge offen". */
export function pantryAmount(item: PantryItem, piece?: PieceName): string {
  if (item.leftover !== undefined) return portionsText(item.leftover.portions);
  if (item.amount === undefined) return de.pantry.noAmount;
  return amountText(
    {
      amount: item.amount,
      name: '-',
      ...(item.unit === undefined ? {} : { unit: item.unit }),
    },
    piece,
  );
}

/** The short label of a unit, as in recipes: "TL", "Stück". */
export function unitLabel(unit: UnitCode): string {
  return amountText({ amount: 1, unit, name: '-' }).replace(/^1 /, '');
}

const DAY_MS = 86_400_000;
const pad = (value: number): string => String(value).padStart(2, '0');
const isoOf = (date: Date): string =>
  `${String(date.getUTCFullYear())}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
const parse = (date: string): Date => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

export function addDays(date: string, days: number): string {
  return isoOf(new Date(parse(date).getTime() + days * DAY_MS));
}

/** Same day next month; past the end of a short month the last day: 31.01. → 28.02. */
export function addMonths(date: string, months: number): string {
  const start = parse(date);
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth() + months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return isoOf(new Date(Date.UTC(year, month, Math.min(start.getUTCDate(), last))));
}

/** The quick buttons of „Haltbar bis“ (A12): the same three everywhere. */
export const QUICK_DATES: readonly { label: string; days?: number; months?: number }[] = [
  { label: de.scan.plus3d, days: 3 },
  { label: de.scan.plus1w, days: 7 },
  { label: de.scan.plus1m, months: 1 },
];

/** The date a quick button sets, counted from `today`. */
export function quickDate(
  today: string,
  quick: { days?: number | undefined; months?: number | undefined },
): string {
  return quick.months !== undefined
    ? addMonths(today, quick.months)
    : addDays(today, quick.days ?? 0);
}

export interface PantryForm {
  name: string;
  /** The name of the chosen food, as typed; empty: none. */
  food: string;
  amount: string;
  unit: UnitCode | '';
  locationId: string;
  bestBefore: string;
  /** Id of the chosen product; empty: none. */
  productId: string;
  /** Id of the photo on the server; empty: none (ADR-038). */
  photoId: string;
}

export type PantryField = keyof PantryForm | 'general';

export function findFood(foods: readonly Food[], text: string): Food | undefined {
  const wanted = text.trim().toLocaleLowerCase('de');
  if (wanted === '') return undefined;
  return foods.find((food) => food.name.toLocaleLowerCase('de') === wanted);
}

export function toPantryForm(
  item: PantryItem | undefined,
  foods: readonly Food[],
  locationId: string,
): PantryForm {
  const food = item?.foodId === undefined ? undefined : foods.find((f) => f.id === item.foodId);
  return {
    name: item?.name ?? '',
    food: food?.name ?? '',
    amount: item?.amount === undefined ? '' : String(item.amount).replace('.', ','),
    unit: item?.unit ?? '',
    locationId: item?.locationId ?? locationId,
    bestBefore: item?.bestBefore ?? '',
    productId: item?.productId ?? '',
    photoId: item?.photoId ?? '',
  };
}

export type PantryFormResult =
  { ok: true; draft: Record<string, unknown> } | { ok: false; findings: Finding[] };

/** The draft for `POST` or `PUT`, without id; a number that does not read goes to the server as text, which names the field. */
export function fromPantryForm(form: PantryForm, foods: readonly Food[]): PantryFormResult {
  const food = findFood(foods, form.food);
  if (form.food.trim() !== '' && food === undefined) {
    return { ok: false, findings: [{ level: 'error', path: 'foodId', code: 'unknown-food' }] };
  }
  const draft: Record<string, unknown> = {
    name: form.name.trim(),
    locationId: form.locationId,
  };
  const amount = form.amount.trim();
  if (amount !== '') {
    const value = parseDecimal(amount);
    if (value === undefined || value <= 0) {
      return { ok: false, findings: [{ level: 'error', path: 'amount', code: 'amount' }] };
    }
    draft['amount'] = value;
  }
  if (food !== undefined) draft['foodId'] = food.id;
  if (form.unit !== '') draft['unit'] = form.unit;
  // A household article has no "Haltbar bis"; a date typed before the food was chosen is dropped (D2).
  if (form.bestBefore !== '' && showsBestBefore(food?.id, foods)) {
    draft['bestBefore'] = form.bestBefore;
  }
  if (form.productId !== '') draft['productId'] = form.productId;
  if (form.photoId !== '') draft['photoId'] = form.photoId;
  return { ok: true, draft };
}

const FIELD_OF_PATH: Readonly<Record<string, PantryField>> = {
  name: 'name',
  foodId: 'food',
  amount: 'amount',
  unit: 'unit',
  locationId: 'locationId',
  bestBefore: 'bestBefore',
  productId: 'productId',
  photoId: 'photoId',
};

/** Texts per field; several findings of one field are joined. */
export function pantryFindings(findings: readonly Finding[]): Partial<Record<PantryField, string>> {
  const result: Partial<Record<PantryField, string>> = {};
  for (const finding of findings) {
    const first = finding.path.split('.')[0] ?? '';
    const field = Object.hasOwn(FIELD_OF_PATH, first)
      ? (FIELD_OF_PATH[first] ?? 'general')
      : 'general';
    const text = findingText(finding);
    const before = result[field];
    if (before === undefined) result[field] = text;
    else if (!before.includes(text)) result[field] = `${before} ${text}`;
  }
  return result;
}

/** Whether "Haltbar bis" is offered: not for a household article; no food chosen counts as a food (D2). */
export function showsBestBefore(
  foodId: string | undefined,
  foods: readonly Pick<Food, 'id' | 'household'>[],
): boolean {
  if (foodId === undefined) return true;
  const food = foods.find((entry) => entry.id === foodId);
  return food === undefined || !isHousehold(food);
}

/** The storage places for household articles (D1); the hint of the pantry offers them when both are missing. */
export const HOUSEHOLD_LOCATIONS = [
  { id: 'bad', name: 'Bad' },
  { id: 'haushaltsschrank', name: 'Haushaltsschrank' },
] as const;

/** Whether the household has neither "Bad" nor "Haushaltsschrank". */
export function lacksHouseholdLocations(locations: readonly { id: string }[]): boolean {
  return HOUSEHOLD_LOCATIONS.every((place) => !locations.some((entry) => entry.id === place.id));
}

/** Pantry entries of the chosen view: `household` = foodId is a household article, `food` = all others, also without foodId. */
export function pantryOfView<T extends { foodId?: string | undefined }>(
  items: readonly T[],
  foods: readonly Pick<Food, 'id' | 'household'>[],
  view: 'food' | 'household',
): T[] {
  const ids = new Set(foods.filter(isHousehold).map((food) => food.id));
  return items.filter(
    (item) => (item.foodId !== undefined && ids.has(item.foodId)) === (view === 'household'),
  );
}

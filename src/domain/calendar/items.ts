// Calendar items of the plan: meals, shopping trips and special days of a range as one sorted list; pure, the dates come from outside (T1, T3, T5, P13, ADR-024).
import type {
  Meal,
  Occasion,
  OccasionType,
  PlanEntry,
  Region,
  ShoppingTrip,
} from '../model/schema.ts';
import { addDays } from '../model/week.ts';
import type { ParsedEvent } from './ical-read.ts';
import { feedItems } from './feed.ts';
import { occasionItems, type BirthdayOf } from './occasions.ts';
import { calendarTexts } from './texts.ts';

export { nearOccasions, occasionDates, type NearOccasion } from './occasions.ts';

export type CalendarKind = 'meal' | 'trip' | 'occasion';
export interface CalendarItem {
  key: string; // 'meal-<id>' · 'trip-<id>-<datum>' · 'occasion-<id>-<datum>' · 'birthday-<personId>-<jahr>' · 'holiday-<code>-<jahr>' · 'feed-<uid-hash>-<datum>'
  kind: CalendarKind;
  id: string;
  date: string;
  endDate?: string;
  time?: string;
  minutes?: number;
  allDay: boolean;
  title: string;
  mealId?: string;
  cooked?: boolean;
  takeAway?: boolean;
  typeId?: string;
  readOnly: boolean;
}

const DAY_MS = 86_400_000;
const WEEK = 7;
const utcOf = (date: string): number => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
};
const daysBetween = (from: string, to: string): number =>
  Math.round((utcOf(to) - utcOf(from)) / DAY_MS);
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The dates of a trip with `from ≤ date ≤ to`: weekly from `trip.date` (once without `repeatWeekly`), up to `until`, without `skip`. */
export function tripDates(trip: ShoppingTrip, from: string, to: string): string[] {
  const last = trip.until !== undefined && trip.until < to ? trip.until : to;
  const skip = new Set(trip.skip ?? []);
  if (!trip.repeatWeekly) {
    return trip.date >= from && trip.date <= last && !skip.has(trip.date) ? [trip.date] : [];
  }
  const ahead = Math.max(0, Math.ceil(daysBetween(trip.date, from) / WEEK));
  const dates: string[] = [];
  for (let date = addDays(trip.date, ahead * WEEK); date <= last; date = addDays(date, WEEK)) {
    if (!skip.has(date)) dates.push(date);
  }
  return dates;
}

/**
 * Date; all-day first; with a time before without; time; without a time by the order of the meal
 * in `meals`; title (German); key.
 */
export function compareItems(
  a: CalendarItem,
  b: CalendarItem,
  meals: readonly Pick<Meal, 'id'>[] = [],
): number {
  const mealIndex = (item: CalendarItem): number => {
    const index = meals.findIndex((meal) => meal.id === item.mealId);
    return index < 0 ? meals.length : index;
  };
  return (
    compareText(a.date, b.date) ||
    Number(b.allDay) - Number(a.allDay) ||
    Number(a.time === undefined) - Number(b.time === undefined) ||
    compareText(a.time ?? '', b.time ?? '') ||
    mealIndex(a) - mealIndex(b) ||
    a.title.localeCompare(b.title, 'de') ||
    compareText(a.key, b.key)
  );
}

/**
 * Meals and trips from `from` to `to` (both inclusive), sorted with `compareItems`. With `types` also
 * the special days (own occasions, birthdays, holidays of `region`, the subscribed calendar) up to
 * `occasionTo` (default `to`).
 */
export function calendarItems(input: {
  from: string;
  to: string;
  entries: readonly PlanEntry[];
  trips: readonly ShoppingTrip[];
  recipeTitles: ReadonlyMap<string, string>;
  meals: readonly Meal[];
  occasions?: readonly Occasion[];
  birthdays?: readonly BirthdayOf[];
  region?: Region | undefined;
  types?: readonly OccasionType[];
  occasionTo?: string;
  /** Events of the subscribed calendar (T5), read-only special days. */
  feedEvents?: readonly ParsedEvent[];
}): CalendarItem[] {
  const { from, to, meals } = input;
  const items: CalendarItem[] = [];
  for (const entry of input.entries) {
    if (entry.date < from || entry.date > to) continue;
    const time = entry.time ?? meals.find((meal) => meal.id === entry.mealId)?.from;
    const recipe =
      entry.recipeId === undefined ? undefined : input.recipeTitles.get(entry.recipeId);
    items.push({
      key: `meal-${entry.id}`,
      kind: 'meal',
      id: entry.id,
      date: entry.date,
      ...(time === undefined ? {} : { time }),
      ...(entry.minutes === undefined ? {} : { minutes: entry.minutes }),
      allDay: false,
      title: recipe ?? entry.text ?? '',
      mealId: entry.mealId,
      cooked: entry.cooked,
      ...(entry.takeAway === true ? { takeAway: true } : {}),
      readOnly: false,
    });
  }
  for (const trip of input.trips) {
    for (const date of tripDates(trip, from, to)) {
      items.push({
        key: `trip-${trip.id}-${date}`,
        kind: 'trip',
        id: trip.id,
        date,
        time: trip.time,
        minutes: trip.minutes,
        allDay: false,
        title: trip.title ?? calendarTexts.trip,
        readOnly: false,
      });
    }
  }
  if (input.types !== undefined) {
    const end = input.occasionTo !== undefined && input.occasionTo > to ? input.occasionTo : to;
    items.push(
      ...occasionItems({
        from,
        to: end,
        occasions: input.occasions ?? [],
        birthdays: input.birthdays ?? [],
        region: input.region,
        types: input.types,
      }),
      ...feedItems({ from, to: end, events: input.feedEvents ?? [], types: input.types }),
    );
  }
  return items.sort((a, b) => compareItems(a, b, meals));
}

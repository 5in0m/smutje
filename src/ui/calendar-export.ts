// Calendar to the outside in the interface: feed address and its webcal link, download links of the .ics file, the ranges „Diese Woche“ and „Dieser Monat“, the options as text (T2, ADR-023).
import type { ApiKeyView } from '../domain/contract/keys.ts';
import type { WeekView } from '../domain/model/schema.ts';
import {
  CALENDAR_CATEGORIES,
  type CalendarCategory,
  type CalendarOptions,
} from '../domain/calendar/options.ts';
import { addMonths } from '../domain/calendar/month.ts';
import { addDays, viewDays } from '../domain/model/week.ts';
import { de } from './i18n/de.ts';

/** The same limit as the server: at most this many days in one file. */
export const MAX_EXPORT_DAYS = 366;
const DAY_MS = 86_400_000;

/** Categories the choice offers: meal plan, shopping and special days (T3). */
export const OFFERED_CATEGORIES: readonly CalendarCategory[] = CALENDAR_CATEGORIES;

/** The start of a new choice: meal plan and shopping, title only, no alarm. */
export function defaultCalendarOptions(): CalendarOptions {
  return { categories: ['meals', 'shopping'], details: 'title', cookAlarm: false };
}

/** The address a calendar app subscribes to. */
export function feedAddress(origin: string, secret: string): string {
  return `${origin}/api/calendar/feed.ics?key=${encodeURIComponent(secret)}`;
}

/** The same address as `webcal://`, which opens the calendar app. */
export function webcalAddress(address: string): string {
  return address.replace(/^https?:\/\//, 'webcal://');
}

function optionQuery(options: Omit<CalendarOptions, 'categories'>): string {
  return `details=${options.details}&cookAlarm=${options.cookAlarm ? '1' : '0'}`;
}

/** The download link of a range. */
export function exportRangeUrl(from: string, to: string, options: CalendarOptions): string {
  const categories = options.categories.join(',');
  return `/api/calendar/export.ics?from=${from}&to=${to}&categories=${categories}&${optionQuery(options)}`;
}

/** The download link of one item, e.g. `meal-<id>` or `trip-<id>-<date>`. */
export function exportItemUrl(key: string, options: Omit<CalendarOptions, 'categories'>): string {
  return `/api/calendar/export.ics?item=${encodeURIComponent(key)}&${optionQuery(options)}`;
}

/** First and last day of the week or month that holds `date`. */
export function rangeOf(
  kind: 'week' | 'month',
  date: string,
  weekStart: number,
  weekView: WeekView,
): { from: string; to: string } {
  if (kind === 'week') {
    const days = viewDays(date, weekView, weekStart);
    return { from: days[0] ?? date, to: days[days.length - 1] ?? date };
  }
  const month = date.slice(0, 7);
  return { from: `${month}-01`, to: addDays(`${addMonths(month, 1)}-01`, -1) };
}

/** Days from `from` to `to`, both included; 0 if `to` is before `from`. */
export function rangeDays(from: string, to: string): number {
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1);
}

/** The options of a feed key for its row: „Speiseplan, Einkauf · Mit Zutaten · Erinnerung“. */
export function optionsText(options: NonNullable<ApiKeyView['options']>): string {
  const parts = [
    options.categories.map((category) => de.calendar.category[category]).join(', '),
    de.calendar.detail[options.details],
  ];
  if (options.cookAlarm) parts.push(de.calendar.cookAlarm);
  return parts.join(' · ');
}

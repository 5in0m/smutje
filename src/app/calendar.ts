// Calendar to the outside: the events of a range or of one item as iCalendar text, from plan, trips, special days, recipes and the current list; for the feed and the .ics file (T2, T3, P13, ADR-023, ADR-024).
import { toIcsEvents, type ExportShoppingLine } from '../domain/calendar/export.ts';
import { writeIcs, type IcsEvent } from '../domain/calendar/ical-write.ts';
import { calendarItems } from '../domain/calendar/items.ts';
import { CALENDAR_CATEGORIES, type CalendarOptions } from '../domain/calendar/options.ts';
import { calendarTexts } from '../domain/calendar/texts.ts';
import { lineState } from '../domain/model/shopping.ts';
import type { ShoppingEvent } from '../domain/model/schema.ts';
import { addDays } from '../domain/model/week.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { listFeedEvents } from './occasion-feed.ts';
import { listBirthdays, listOccasions } from './occasions.ts';
import { listPlan } from './plan.ts';
import { readAllRecipes } from './recipes.ts';
import { getSettings } from './settings.ts';
import { getCurrentList, listEvents } from './shopping.ts';
import { listTrips } from './trips.ts';

/** At most this many days in one file (from and to included). */
export const MAX_EXPORT_DAYS = 366;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** Days from `from` to `to`, both included; 0 if `to` is before `from`. */
export function rangeDays(from: string, to: string): number {
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1);
}

/** The lines of the current list with their status, or null without a list. */
function currentLines(store: DocumentStore): ExportShoppingLine[] | null {
  const current = getCurrentList(store);
  if (current === undefined) return null;
  const byKey = new Map<string, ShoppingEvent[]>();
  for (const { event } of listEvents(store, current.list.id)) {
    byKey.set(event.key, [...(byKey.get(event.key) ?? []), event]);
  }
  return current.list.lines.map((line) => ({
    line,
    status: lineState(byKey.get(line.key) ?? []).status,
  }));
}

/** The events from `from` to `to` (both included) that `options` asks for; special days up to `occasionTo` (default `to`). */
export function calendarEvents(
  store: DocumentStore,
  input: { from: string; to: string; options: CalendarOptions; occasionTo?: string },
): IcsEvent[] {
  const settings = getSettings(store);
  const entries = listPlan(store, { from: input.from, to: input.to }).entries.map((e) => e.entry);
  const recipes = readAllRecipes(store).recipes.map((r) => r.recipe);
  const items = calendarItems({
    from: input.from,
    to: input.to,
    entries,
    trips: listTrips(store).trips.map((t) => t.trip),
    recipeTitles: new Map(recipes.map((recipe) => [recipe.id, recipe.title])),
    meals: settings.meals,
    occasions: listOccasions(store).occasions.map((o) => o.occasion),
    birthdays: listBirthdays(store),
    region: settings.region,
    types: settings.occasionTypes,
    feedEvents: listFeedEvents(store),
    ...(input.occasionTo === undefined ? {} : { occasionTo: input.occasionTo }),
  });
  return toIcsEvents({
    items,
    options: input.options,
    entries: new Map(entries.map((entry) => [entry.id, entry])),
    recipes: new Map(recipes.map((recipe) => [recipe.id, recipe])),
    shoppingLines: input.options.details === 'shopping' ? currentLines(store) : null,
    settings,
  });
}

/** The day an item key stands for: a trip carries it, a meal has it at its entry. */
function dayOfKey(store: DocumentStore, key: string): string | undefined {
  if (key.startsWith('trip-')) {
    const date = key.slice(-10);
    return DATE.test(date) ? date : undefined;
  }
  if (key.startsWith('meal-')) {
    const data = store.get('plan-entry', key.slice('meal-'.length))?.data;
    const date: unknown =
      typeof data === 'object' && data !== null
        ? (data as Record<string, unknown>)['date']
        : undefined;
    return typeof date === 'string' && DATE.test(date) ? date : undefined;
  }
  return undefined;
}

/** The one event with this key, in every category; undefined if there is none. */
export function calendarItemEvent(
  store: DocumentStore,
  key: string,
  options: Omit<CalendarOptions, 'categories'>,
): IcsEvent | undefined {
  const date = dayOfKey(store, key);
  if (date === undefined) return undefined;
  const events = calendarEvents(store, {
    from: date,
    to: date,
    options: { ...options, categories: [...CALENDAR_CATEGORIES] },
  });
  return events.find((event) => event.key === key);
}

/** A whole calendar named „Smutje“ in the household's time zone; `stamp` is the time of the answer. */
export function calendarText(
  store: DocumentStore,
  events: readonly IcsEvent[],
  stamp: string,
): string {
  return writeIcs(events, {
    timeZone: getSettings(store).timeZone,
    stamp,
    calendarName: calendarTexts.calendarName,
  });
}

/** The window of the feed around `today`. */
export function feedRange(
  today: string,
  window: { pastDays: number; futureDays: number },
): {
  from: string;
  to: string;
} {
  return { from: addDays(today, -window.pastDays), to: addDays(today, window.futureDays) };
}

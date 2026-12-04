// The calendar items of the plan copy on the device: meals, shopping trips and special days (own, birthdays, holidays of the state) for week, month and the list „Sondertermine“ (T1, T3, ADR-024).
import type { PlanSnapshot } from '../domain/contract/plan.ts';
import { calendarItems, type CalendarItem } from '../domain/calendar/items.ts';
import { isBirthdayItem, isHolidayItem, itemOnDay } from '../domain/calendar/occasions.ts';
import type { Recipe } from '../domain/model/schema.ts';

export { isBirthdayItem, isHolidayItem, itemOnDay };

/** Everything from `from` to `to` (special days up to `occasionTo`), in calendar order. */
export function snapshotItems(
  snapshot: PlanSnapshot,
  recipes: readonly Pick<Recipe, 'id' | 'title'>[],
  range: { from: string; to: string; occasionTo?: string },
): CalendarItem[] {
  return calendarItems({
    ...range,
    entries: snapshot.entries.map((e) => e.entry),
    trips: snapshot.trips.map((t) => t.trip),
    recipeTitles: new Map(recipes.map((recipe) => [recipe.id, recipe.title])),
    meals: snapshot.settings.meals,
    occasions: snapshot.occasions.map((o) => o.occasion),
    birthdays: snapshot.birthdays,
    region: snapshot.settings.region,
    types: snapshot.settings.occasionTypes,
    feedEvents: snapshot.feedEvents,
  });
}

/** The special days that stand on `date` (multi-day ones on each of their days). */
export function occasionsOn(items: readonly CalendarItem[], date: string): CalendarItem[] {
  return items.filter((item) => item.kind === 'occasion' && itemOnDay(item, date));
}

/** CSS class of an item: holidays calm, other special days in sage (T3). */
export function itemClass(item: CalendarItem): string {
  if (item.kind !== 'occasion') return item.kind;
  return isHolidayItem(item) ? 'occasion holiday' : 'occasion';
}

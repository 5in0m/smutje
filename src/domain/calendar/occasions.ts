// Special days as calendar items: own occasions with their repeats, birthdays of the people, holidays of the federal state; and which of them are near a day (T3, P13, ADR-024).
import { FALLBACK_OCCASION_TYPE } from '../model/occasion-types.ts';
import type { Birthday, Occasion, OccasionType, Region } from '../model/schema.ts';
import { addDays } from '../model/week.ts';
import { holidays } from './holidays.ts';
import type { CalendarItem } from './items.ts';
import { calendarTexts } from './texts.ts';

const DAY_MS = 86_400_000;
const WEEK = 7;
const utcOf = (date: string): number => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
};
const daysBetween = (from: string, to: string): number =>
  Math.round((utcOf(to) - utcOf(from)) / DAY_MS);
const pad = (n: number): string => String(n).padStart(2, '0');
const yearOf = (date: string): number => Number(date.slice(0, 4));
const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Month and day in `year`; 29 February falls on the 28th in years without it. */
export function dayInYear(year: number, month: number, day: number): string {
  const shown = month === 2 && day === 29 && !isLeap(year) ? 28 : day;
  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(shown)}`;
}

/** True if `[start, end]` and `[from, to]` share a day. */
const overlaps = (start: string, end: string, from: string, to: string): boolean =>
  start <= to && end >= from;

/**
 * The start dates of an occasion whose days touch `[from, to]`: once, yearly on the same day and
 * month (29.02. on the 28th in years without it), or weekly from `date`.
 */
export function occasionDates(
  o: Pick<Occasion, 'date' | 'endDate' | 'repeat'>,
  from: string,
  to: string,
): string[] {
  const length = o.endDate === undefined ? 0 : daysBetween(o.date, o.endDate);
  const touches = (start: string): boolean => overlaps(start, addDays(start, length), from, to);
  if (o.repeat === 'once') return touches(o.date) ? [o.date] : [];
  const dates: string[] = [];
  if (o.repeat === 'weekly') {
    const ahead = Math.max(0, Math.floor((daysBetween(o.date, from) - length) / WEEK));
    for (let date = addDays(o.date, ahead * WEEK); date <= to; date = addDays(date, WEEK)) {
      if (touches(date)) dates.push(date);
    }
    return dates;
  }
  const month = Number(o.date.slice(5, 7));
  const day = Number(o.date.slice(8, 10));
  const first = Math.max(yearOf(o.date), yearOf(from) - 1);
  for (let year = first; year <= yearOf(to); year += 1) {
    const date = dayInYear(year, month, day);
    if (touches(date)) dates.push(date);
  }
  return dates;
}

export interface BirthdayOf {
  personId: string;
  name: string;
  birthday: Birthday;
}

/** Own occasions, birthdays and holidays that touch `[from, to]`, unsorted. */
export function occasionItems(input: {
  from: string;
  to: string;
  occasions: readonly Occasion[];
  birthdays: readonly BirthdayOf[];
  region?: Region | undefined;
  types: readonly OccasionType[];
}): CalendarItem[] {
  const { from, to } = input;
  const known = new Set(input.types.map((type) => type.id));
  const items: CalendarItem[] = [];
  for (const o of input.occasions) {
    const length = o.endDate === undefined ? 0 : daysBetween(o.date, o.endDate);
    for (const date of occasionDates(o, from, to)) {
      items.push({
        key: `occasion-${o.id}-${date}`,
        kind: 'occasion',
        id: o.id,
        date,
        ...(length > 0 ? { endDate: addDays(date, length) } : {}),
        ...(o.time === undefined ? {} : { time: o.time }),
        ...(o.minutes === undefined ? {} : { minutes: o.minutes }),
        allDay: o.time === undefined,
        title: o.title,
        typeId: known.has(o.typeId) ? o.typeId : FALLBACK_OCCASION_TYPE,
        readOnly: false,
      });
    }
  }
  for (let year = yearOf(from); year <= yearOf(to); year += 1) {
    for (const { personId, name, birthday } of input.birthdays) {
      const date = dayInYear(year, birthday.month, birthday.day);
      if (date < from || date > to) continue;
      const age = birthday.year === undefined ? undefined : year - birthday.year;
      if (age !== undefined && age < 0) continue;
      const title = `${calendarTexts.birthday} ${name}`;
      items.push({
        key: `birthday-${personId}-${String(year)}`,
        kind: 'occasion',
        id: personId,
        date,
        allDay: true,
        title: age === undefined || age === 0 ? title : `${title} (${String(age)})`,
        typeId: 'geburtstag',
        readOnly: true,
      });
    }
    for (const holiday of holidays(year, input.region)) {
      if (!overlaps(holiday.date, holiday.endDate ?? holiday.date, from, to)) continue;
      items.push({
        key: `holiday-${holiday.code}-${String(year)}`,
        kind: 'occasion',
        id: holiday.code,
        date: holiday.date,
        ...(holiday.endDate === undefined ? {} : { endDate: holiday.endDate }),
        allDay: true,
        title: holiday.name,
        typeId: holiday.typeId,
        readOnly: true,
      });
    }
  }
  return items;
}

/** True for a birthday or holiday item; changed at the person or not at all. */
export const isHolidayItem = (item: CalendarItem): boolean => item.key.startsWith('holiday-');
export const isBirthdayItem = (item: CalendarItem): boolean => item.key.startsWith('birthday-');

/** True if the item stands on `date`: from its start to its end. */
export const itemOnDay = (item: CalendarItem, date: string): boolean =>
  item.date <= date && (item.endDate ?? item.date) >= date;

export interface NearOccasion {
  typeId: string;
  name: string;
  tags: string[];
  title: string;
  start: string;
  days: number;
}

/**
 * The special days whose window `[start − leadDays, end]` contains `date`; `days` = days until the
 * start (0 once begun); sorted by `days`, then title. A missing kind counts as `eigener`. For T4.
 */
export function nearOccasions(input: {
  date: string;
  items: readonly CalendarItem[];
  types: readonly OccasionType[];
}): NearOccasion[] {
  const fallback = input.types.find((type) => type.id === FALLBACK_OCCASION_TYPE);
  const near: NearOccasion[] = [];
  for (const item of input.items) {
    if (item.kind !== 'occasion') continue;
    const type = input.types.find((t) => t.id === item.typeId) ?? fallback;
    const lead = type?.leadDays ?? 0;
    if (input.date < addDays(item.date, -lead) || input.date > (item.endDate ?? item.date))
      continue;
    near.push({
      typeId: type?.id ?? FALLBACK_OCCASION_TYPE,
      name: type?.name ?? '',
      tags: [...(type?.tags ?? [])],
      title: item.title,
      start: item.date,
      days: Math.max(0, daysBetween(input.date, item.date)),
    });
  }
  return near.sort(
    (a, b) =>
      a.days - b.days || a.title.localeCompare(b.title, 'de') || compareText(a.start, b.start),
  );
}

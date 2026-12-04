// The form of a shopping trip, the German month label and the weekday heads of the month (T1, P13).
import type { Settings, ShoppingTrip } from '../domain/model/schema.ts';
import { addDays, weekDays } from '../domain/model/week.ts';
import { de } from './i18n/de.ts';

export interface TripForm {
  date: string;
  time: string;
  minutes: string;
  title: string;
  repeat: boolean;
  until: string;
}
export type TripField = 'time' | 'minutes' | 'until';
export type TripDraft = Omit<ShoppingTrip, 'id' | 'skip'>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const WHOLE = /^\d+$/;

/** A stored trip, or a new one on `date` with the household's defaults. */
export function toTripForm(
  trip: ShoppingTrip | undefined,
  date: string,
  defaults: Settings['tripDefaults'],
): TripForm {
  if (trip === undefined) {
    return {
      date,
      time: defaults.time,
      minutes: String(defaults.minutes),
      title: '',
      repeat: false,
      until: '',
    };
  }
  return {
    date: trip.date,
    time: trip.time,
    minutes: String(trip.minutes),
    title: trip.title ?? '',
    repeat: trip.repeatWeekly,
    until: trip.until ?? '',
  };
}

/** The trip to send, or the German messages per field; „Bis“ counts only with „Jede Woche“. */
export function fromTripForm(
  form: TripForm,
): { ok: true; draft: TripDraft } | { ok: false; errors: Partial<Record<TripField, string>> } {
  const errors: Partial<Record<TripField, string>> = {};
  // `<input type="time">` may give seconds; the trip keeps minutes.
  const time = form.time.trim().slice(0, 5);
  if (!TIME.test(time)) errors.time = de.plan.timeInvalid;
  const rawMinutes = form.minutes.trim();
  const minutes = Number(rawMinutes);
  if (!WHOLE.test(rawMinutes) || minutes < 5 || minutes > 600) {
    errors.minutes = de.plan.minutesInvalid;
  }
  const until = form.repeat ? form.until.trim() : '';
  if (until !== '' && until < form.date) errors.until = de.trip.error.until;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const title = form.title.trim();
  return {
    ok: true,
    draft: {
      date: form.date,
      time,
      minutes,
      ...(title === '' ? {} : { title }),
      repeatWeekly: form.repeat,
      ...(until === '' ? {} : { until }),
    },
  };
}

const utc = (date: string): Date => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};
const monthFormat = new Intl.DateTimeFormat('de-DE', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const weekdayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: 'UTC' });

/** „Dezember 2026“ for '2026-12'. */
export const monthLabel = (month: string): string => monthFormat.format(utc(`${month}-01`));

/** Short weekday names from `weekStart` on: „Mo“ … „So“. */
export function weekdayHeads(weekStart: number): string[] {
  // Any week works; 2026-11-16 is a Monday.
  const first = weekDays('2026-11-16', weekStart)[0] ?? '2026-11-16';
  return Array.from({ length: 7 }, (_, index) => weekdayFormat.format(utc(addDays(first, index))));
}

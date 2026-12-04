// The form of a special day and of a birthday: from the stored data and back, with German messages per field (T3, P13, ADR-024).
import type { Birthday, Occasion } from '../domain/model/schema.ts';
import { de } from './i18n/de.ts';

export interface OccasionForm {
  title: string;
  typeId: string;
  date: string;
  endDate: string;
  time: string;
  repeat: Occasion['repeat'];
  guests: string;
  note: string;
}
export type OccasionField = 'title' | 'endDate' | 'time' | 'guests';
export type OccasionDraft = Omit<Occasion, 'id'>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const WHOLE = /^\d+$/;
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** A stored occasion, or a new one on `date` of the kind `typeId`. */
export function toOccasionForm(
  occasion: Occasion | undefined,
  date: string,
  typeId = 'eigener',
): OccasionForm {
  if (occasion === undefined) {
    return { title: '', typeId, date, endDate: '', time: '', repeat: 'once', guests: '', note: '' };
  }
  return {
    title: occasion.title,
    typeId: occasion.typeId,
    date: occasion.date,
    endDate: occasion.endDate ?? '',
    time: occasion.time ?? '',
    repeat: occasion.repeat,
    guests: occasion.guests === undefined ? '' : String(occasion.guests),
    note: occasion.note ?? '',
  };
}

/** The occasion to send, or the German messages per field; the minutes stay as stored. */
export function fromOccasionForm(
  form: OccasionForm,
  minutes?: number,
):
  | { ok: true; draft: OccasionDraft }
  | { ok: false; errors: Partial<Record<OccasionField, string>> } {
  const errors: Partial<Record<OccasionField, string>> = {};
  const title = form.title.trim();
  if (title === '') errors.title = de.occasion.error.title;
  // `<input type="time">` may give seconds; Smutje keeps minutes.
  const time = form.time.trim().slice(0, 5);
  if (time !== '' && !TIME.test(time)) errors.time = de.plan.timeInvalid;
  const endDate = form.endDate.trim();
  if (endDate !== '' && endDate < form.date) errors.endDate = de.occasion.error.end;
  const rawGuests = form.guests.trim();
  const guests = Number(rawGuests);
  if (rawGuests !== '' && (!WHOLE.test(rawGuests) || guests < 1 || guests > 200)) {
    errors.guests = de.occasion.error.guests;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const note = form.note.trim();
  return {
    ok: true,
    draft: {
      title,
      typeId: form.typeId,
      date: form.date,
      ...(endDate === '' || endDate === form.date ? {} : { endDate }),
      ...(time === '' ? {} : { time }),
      ...(time === '' || minutes === undefined ? {} : { minutes }),
      repeat: form.repeat,
      ...(rawGuests === '' ? {} : { guests }),
      ...(note === '' ? {} : { note }),
    },
  };
}

export interface BirthdayForm {
  day: string;
  month: string;
  year: string;
}

export function toBirthdayForm(birthday: Birthday | undefined): BirthdayForm {
  return birthday === undefined
    ? { day: '', month: '', year: '' }
    : {
        day: String(birthday.day),
        month: String(birthday.month),
        year: birthday.year === undefined ? '' : String(birthday.year),
      };
}

/** The birthday to send, or the message „Diesen Tag gibt es nicht.“; 29 February is allowed. */
export function fromBirthdayForm(
  form: BirthdayForm,
): { ok: true; birthday: Birthday } | { ok: false; error: string } {
  const [day, month, year] = [form.day.trim(), form.month.trim(), form.year.trim()];
  const bad = { ok: false, error: de.people.error.birthday } as const;
  if (!WHOLE.test(day) || !WHOLE.test(month) || (year !== '' && !WHOLE.test(year))) return bad;
  const [d, m, y] = [Number(day), Number(month), Number(year)];
  if (m < 1 || m > 12 || d < 1 || d > (MONTH_DAYS[m - 1] ?? 0)) return bad;
  if (year !== '' && (y < 1900 || y > 2100)) return bad;
  return { ok: true, birthday: { month: m, day: d, ...(year === '' ? {} : { year: y }) } };
}

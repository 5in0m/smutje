// Tests the form of a shopping trip, the month label and the weekday heads (T1).
import { describe, expect, it } from 'vitest';
import { de } from './i18n/de.ts';
import { fromTripForm, monthLabel, toTripForm, weekdayHeads, type TripForm } from './trip-form.ts';

const defaults = { time: '10:00', minutes: 60 };
const base: TripForm = toTripForm(undefined, '2026-11-28', defaults);

describe('toTripForm', () => {
  it('seeds a new trip with the defaults', () => {
    expect(base).toEqual({
      date: '2026-11-28',
      time: '10:00',
      minutes: '60',
      title: '',
      repeat: false,
      until: '',
    });
  });

  it('reads a stored trip', () => {
    expect(
      toTripForm(
        {
          id: '00000000-0000-4000-8000-000000000001',
          date: '2026-11-28',
          time: '09:30',
          minutes: 45,
          title: 'Markt',
          repeatWeekly: true,
          until: '2026-12-19',
        },
        '2026-12-05',
        defaults,
      ),
    ).toEqual({
      date: '2026-11-28',
      time: '09:30',
      minutes: '45',
      title: 'Markt',
      repeat: true,
      until: '2026-12-19',
    });
  });
});

describe('fromTripForm', () => {
  it('builds a weekly trip without title', () => {
    expect(fromTripForm({ ...base, repeat: true, time: '10:00:00' })).toEqual({
      ok: true,
      draft: { date: '2026-11-28', time: '10:00', minutes: 60, repeatWeekly: true },
    });
  });

  it('drops until without repeat and keeps a title', () => {
    expect(fromTripForm({ ...base, title: ' Markt ', until: '2026-12-19' })).toEqual({
      ok: true,
      draft: {
        date: '2026-11-28',
        time: '10:00',
        minutes: 60,
        title: 'Markt',
        repeatWeekly: false,
      },
    });
  });

  it('names wrong time, minutes and until', () => {
    expect(
      fromTripForm({ ...base, time: '', minutes: '3', repeat: true, until: '2026-11-21' }),
    ).toEqual({
      ok: false,
      errors: {
        time: de.plan.timeInvalid,
        minutes: de.plan.minutesInvalid,
        until: de.trip.error.until,
      },
    });
  });
});

it('labels the month and the weekdays', () => {
  expect(monthLabel('2026-12')).toBe('Dezember 2026');
  expect(weekdayHeads(1)).toEqual(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
  expect(weekdayHeads(7)[0]).toBe('So');
});

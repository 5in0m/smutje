// Tests the iCalendar reader with invented files: whole days, zones, UTC, folding, repeats, skipped events, limits and the round trip through the writer (T5).
import { describe, expect, it } from 'vitest';
import { defaultOccasionTypes } from '../model/occasion-types.ts';
import birthdaysIcs from './fixtures/geburtstage.ics?raw';
import eventsIcs from './fixtures/termine.ics?raw';
import { guessOccasionType, ICS_LIMITS, parseIcs, unescapeText } from './ical-read.ts';
import { writeIcs, type IcsEvent } from './ical-write.ts';

const opts = { timeZone: 'Europe/Berlin' };

function parsed(text: string) {
  const result = parseIcs(text, opts);
  if ('error' in result) throw new Error(result.error);
  return result;
}

describe('parseIcs', () => {
  it('reads birthdays as yearly whole days', () => {
    const { events, skipped, simplified } = parsed(birthdaysIcs);
    expect(events).toEqual([
      {
        uid: 'geb-1@example.invalid',
        title: 'Geburtstag Erika Musterfrau',
        date: '1980-03-15',
        repeat: 'yearly',
      },
      {
        uid: 'geb-2@example.invalid',
        title: 'Geburtstag Max Mustermann',
        date: '1992-07-04',
        repeat: 'yearly',
      },
    ]);
    expect(skipped).toEqual([]);
    expect(simplified).toBe(0);
  });

  it('reads zones, UTC, durations, folding, weekly and skips the rest', () => {
    const { events, skipped, simplified } = parsed(eventsIcs);
    const byUid = new Map(events.map((e) => [e.uid, e]));
    expect(byUid.get('a1@example.invalid')).toMatchObject({
      title: 'Bescherung, dann Essen',
      date: '2026-12-24',
      time: '18:00',
      minutes: 90,
    });
    expect(byUid.get('a2@example.invalid')).toMatchObject({
      date: '2026-12-24',
      time: '18:00',
      minutes: 120,
    });
    const ski = byUid.get('a3@example.invalid');
    expect(ski?.date).toBe('2026-12-28');
    expect(ski?.endDate).toBe('2026-12-30');
    expect(ski?.title).toBe('Skiurlaub mit Fondue-Abend und sehr langem Titel für die Küche');
    expect(byUid.get('a5@example.invalid')?.repeat).toBe('once');
    expect(byUid.get('a8@example.invalid')).toMatchObject({ time: '19:00', repeat: 'weekly' });
    expect(simplified).toBe(1);
    expect(skipped).toEqual([
      { reason: 'cancelled', title: 'Abgesagt' },
      { reason: 'no-title' },
      { reason: 'bad-date', title: 'Kaputtes Datum' },
    ]);
  });

  it('unfolds a line inside a character sequence', () => {
    const text =
      'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:K\r\n äse\r\nDTSTART;VALUE=DATE:20261201\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
    expect(parsed(text).events[0]?.title).toBe('Käse');
  });

  it('shortens a title to 80 characters', () => {
    const text = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:${'ä'.repeat(100)}\nDTSTART;VALUE=DATE:20261201\nEND:VEVENT\nEND:VCALENDAR`;
    const title = parsed(text).events[0]?.title ?? '';
    expect(Array.from(title)).toHaveLength(80);
    expect(title.endsWith('…')).toBe(true);
  });

  it('turns UTC into the household time', () => {
    const text =
      'BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:X\nDTSTART:20261224T170000Z\nEND:VEVENT\nEND:VCALENDAR';
    expect(parsed(text).events[0]).toMatchObject({ date: '2026-12-24', time: '18:00' });
  });

  it('reads an unknown zone as household time', () => {
    const text =
      'BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:X\nDTSTART;TZID=Mars/Olympus:20260701T120000\nEND:VEVENT\nEND:VCALENDAR';
    expect(parsed(text).events[0]).toMatchObject({ date: '2026-07-01', time: '12:00' });
  });

  it('refuses text that is no calendar', () => {
    expect(parseIcs('Hallo', opts)).toEqual({ error: 'not-ical' });
  });

  it('refuses more than 2000 events', () => {
    const one = 'BEGIN:VEVENT\nSUMMARY:X\nDTSTART;VALUE=DATE:20260101\nEND:VEVENT\n';
    const text = `BEGIN:VCALENDAR\n${one.repeat(ICS_LIMITS.maxEvents + 1)}END:VCALENDAR`;
    expect(parseIcs(text, opts)).toEqual({ error: 'too-many' });
    const fine = `BEGIN:VCALENDAR\n${one.repeat(ICS_LIMITS.maxEvents)}END:VCALENDAR`;
    expect(parsed(fine).events).toHaveLength(ICS_LIMITS.maxEvents);
  });

  it('skips an event with a line that is too long', () => {
    const long = `DESCRIPTION:${'x'.repeat(ICS_LIMITS.maxLine)}`;
    const text = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:X\nDTSTART;VALUE=DATE:20260101\n${long}\nEND:VEVENT\nEND:VCALENDAR`;
    expect(parsed(text).skipped).toEqual([{ reason: 'line-too-long' }]);
  });

  it('reads back what the writer wrote, with the Smutje key', () => {
    const event: IcsEvent = {
      key: 'occasion-00000000-0000-4000-8000-000000000001-2026-12-24',
      kind: 'occasion',
      id: '00000000-0000-4000-8000-000000000001',
      date: '2026-12-24',
      time: '18:00',
      minutes: 90,
      summary: 'Heiligabend; Gans, Klöße',
    };
    const whole: IcsEvent = {
      ...event,
      key: 'trip-x-2026-12-28',
      kind: 'trip',
      date: '2026-12-28',
      summary: 'Einkauf',
    };
    delete whole.time;
    delete whole.minutes;
    const text = writeIcs([event, whole], {
      timeZone: 'Europe/Berlin',
      stamp: '2026-12-02T08:00:00.000Z',
      calendarName: 'Smutje',
    });
    const [first, second] = parsed(text).events;
    expect(first).toMatchObject({
      title: event.summary,
      date: event.date,
      time: event.time,
      minutes: 90,
      smutjeKey: event.key,
    });
    expect(second).toMatchObject({ title: 'Einkauf', date: '2026-12-28', smutjeKey: whole.key });
    expect(second?.time).toBeUndefined();
    expect(second?.endDate).toBeUndefined();
  });
});

describe('unescapeText', () => {
  it('undoes the escaping of the writer', () => {
    expect(unescapeText('a\\;b\\,c\\\\d\\ne')).toBe('a;b,c\\d\ne');
  });
});

describe('guessOccasionType', () => {
  it('takes the first kind whose word is in the title', () => {
    expect(guessOccasionType('Geburtstag Oma', defaultOccasionTypes)).toBe('geburtstag');
    expect(guessOccasionType('Zahnarzt', defaultOccasionTypes)).toBe('eigener');
    expect(guessOccasionType('Sommer-PARTY', defaultOccasionTypes)).toBe('feier');
  });
});

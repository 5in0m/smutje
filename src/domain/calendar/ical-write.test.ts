// Tests the iCalendar writer: UTC times across daylight saving, escaping, folding, whole days, frame and ids (T2).
import { describe, expect, it } from 'vitest';
import { escapeText, foldLine, writeIcs, zonedToUtc, type IcsEvent } from './ical-write.ts';

const opts = {
  timeZone: 'Europe/Berlin',
  stamp: '2026-12-02T08:00:00.000Z',
  calendarName: 'Smutje',
};
const meal: IcsEvent = {
  key: 'meal-00000000-0000-4000-8000-000000000001',
  kind: 'meal',
  id: '00000000-0000-4000-8000-000000000001',
  date: '2026-12-24',
  time: '18:00',
  minutes: 90,
  summary: 'Abend: Gans, Rotkohl; Klöße',
  description: 'Zutaten:\n1 Gans\nAus Smutje',
  alarmMinutes: 50,
};

describe('zonedToUtc', () => {
  it('converts winter and summer time', () => {
    expect(zonedToUtc('2026-12-24', '18:00', 'Europe/Berlin')).toBe('20261224T170000Z');
    expect(zonedToUtc('2026-07-01', '18:00', 'Europe/Berlin')).toBe('20260701T160000Z');
  });
  it('takes a time in the spring gap as after the change', () => {
    expect(zonedToUtc('2026-03-29', '02:30', 'Europe/Berlin')).toBe('20260329T013000Z');
  });
  it('takes the first of a doubled autumn hour as the later offset', () => {
    expect(zonedToUtc('2026-10-25', '02:30', 'Europe/Berlin')).toBe('20261025T013000Z');
  });
  it('works for other zones', () => {
    expect(zonedToUtc('2026-12-24', '18:00', 'UTC')).toBe('20261224T180000Z');
    expect(zonedToUtc('2026-12-24', '18:00', 'America/New_York')).toBe('20261224T230000Z');
  });
});

describe('escapeText', () => {
  it('escapes comma, semicolon, backslash and line breaks', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
    expect(escapeText('x\r\ny')).toBe('x\\ny');
  });
});

describe('foldLine', () => {
  it('keeps every line within 75 octets and unfolds back', () => {
    const line = `SUMMARY:${'ä'.repeat(100)}`;
    const folded = foldLine(line);
    for (const part of folded.split('\r\n')) {
      expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    }
    expect(folded.replaceAll('\r\n ', '')).toBe(line);
    expect(folded).not.toContain('�');
  });
  it('leaves a short line alone', () => {
    expect(foldLine('VERSION:2.0')).toBe('VERSION:2.0');
  });
});

describe('writeIcs', () => {
  const text = writeIcs([meal], opts);

  it('writes the frame and ends every line with CRLF', () => {
    expect(
      text.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Smutje//Smutje//DE\r\n'),
    ).toBe(true);
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(text.replaceAll('\r\n', '')).not.toContain('\n');
    expect(text).toContain('X-WR-CALNAME:Smutje\r\n');
    expect(text).toContain('METHOD:PUBLISH\r\n');
  });
  it('writes id, stamp, times and alarm of an event', () => {
    const unfolded = text.replaceAll('\r\n ', '');
    expect(unfolded).toContain(`UID:${meal.key}@smutje\r\n`);
    expect(unfolded).toContain('DTSTAMP:20261202T080000Z\r\n');
    expect(unfolded).toContain('DTSTART:20261224T170000Z\r\nDTEND:20261224T183000Z\r\n');
    expect(unfolded).toContain('SUMMARY:Abend: Gans\\, Rotkohl\\; Klöße\r\n');
    expect(unfolded).toContain('DESCRIPTION:Zutaten:\\n1 Gans\\nAus Smutje\r\n');
    expect(unfolded).toContain('X-SMUTJE-KIND:meal\r\n');
    expect(unfolded).toContain(`X-SMUTJE-ID:${meal.id}\r\n`);
    expect(unfolded).toContain(
      'BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT50M\r\nDESCRIPTION:Kochen beginnen\r\nEND:VALARM\r\n',
    );
  });
  it('lasts 60 minutes without minutes and has no alarm without alarmMinutes', () => {
    const plain: IcsEvent = { ...meal };
    delete plain.minutes;
    delete plain.alarmMinutes;
    delete plain.description;
    const out = writeIcs([plain], opts);
    expect(out).toContain('DTEND:20261224T180000Z\r\n');
    expect(out).not.toContain('VALARM');
    expect(out).not.toContain('DESCRIPTION');
  });
  it('writes whole days with the day after the end', () => {
    const out = writeIcs(
      [
        {
          key: 'occasion-x-2026-12-24',
          kind: 'occasion',
          id: 'x',
          date: '2026-12-24',
          endDate: '2026-12-26',
          summary: 'Weihnachten',
        },
      ],
      opts,
    );
    expect(out).toContain('DTSTART;VALUE=DATE:20261224\r\n');
    expect(out).toContain('DTEND;VALUE=DATE:20261227\r\n');
  });
  it('writes an empty calendar', () => {
    expect(writeIcs([], opts)).not.toContain('VEVENT');
  });
});

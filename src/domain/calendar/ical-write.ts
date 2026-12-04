// Writes calendar events as iCalendar (RFC 5545): frame, events with UTC times or whole days, text escaping, line folding, cook alarm; pure, the stamp comes from outside (T2, P13, ADR-023).
import { addDays } from '../model/week.ts';
import type { CalendarKind } from './items.ts';
import { calendarTexts } from './texts.ts';

export interface IcsEvent {
  key: string;
  kind: CalendarKind;
  id: string;
  date: string;
  endDate?: string;
  time?: string; // without time: all day
  minutes?: number;
  summary: string;
  description?: string;
  alarmMinutes?: number;
}

const CRLF = '\r\n';
const MAX_OCTETS = 75;
const MINUTE_MS = 60_000;
const DEFAULT_MINUTES = 60;
const encoder = new TextEncoder();

/** RFC 5545 §3.3.11: `\` → `\\`, `;` → `\;`, `,` → `\,`, line break → `\n`. */
export function escapeText(s: string): string {
  return s
    .replaceAll('\\', '\\\\')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** RFC 5545 §3.1: at most 75 octets per line, continued with CRLF and one space, never inside a character. */
export function foldLine(line: string): string {
  const lines: string[] = [];
  let current = '';
  let octets = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    const limit = lines.length === 0 ? MAX_OCTETS : MAX_OCTETS - 1;
    if (octets + size > limit) {
      lines.push(current);
      current = '';
      octets = 0;
    }
    current += char;
    octets += size;
  }
  lines.push(current);
  return lines.join(`${CRLF} `);
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterOf(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/** How far the wall clock of `timeZone` is ahead of UTC at the instant `ms`, in milliseconds. */
export function offsetAt(ms: number, timeZone: string): number {
  const parts: Record<string, number> = {};
  for (const part of formatterOf(timeZone).formatToParts(new Date(ms))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  const wall = Date.UTC(
    parts['year'] ?? 1970,
    (parts['month'] ?? 1) - 1,
    parts['day'] ?? 1,
    parts['hour'] ?? 0,
    parts['minute'] ?? 0,
    parts['second'] ?? 0,
  );
  return wall - ms;
}

function localAsUtc(date: string, time: string): number {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return Date.UTC(year, month - 1, day, hour, minute);
}

/** The instant of a local date and time in `timeZone`; a time in the spring gap counts as after the change. */
export function zonedMs(date: string, time: string, timeZone: string): number {
  const guess = localAsUtc(date, time);
  const o1 = offsetAt(guess, timeZone);
  const t = guess - o1;
  const o2 = offsetAt(t, timeZone);
  return o1 === o2 ? t : guess - o2;
}

const utcStamp = (ms: number): string =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/** Local date and time in `timeZone` as UTC: `JJJJMMTTTHHMMSSZ`. */
export function zonedToUtc(date: string, time: string, timeZone: string): string {
  return utcStamp(zonedMs(date, time, timeZone));
}

const dateValue = (date: string): string => date.replaceAll('-', '');

function eventLines(event: IcsEvent, opts: { timeZone: string; stampLine: string }): string[] {
  const lines = ['BEGIN:VEVENT', `UID:${event.key}@smutje`, opts.stampLine];
  if (event.time === undefined) {
    lines.push(
      `DTSTART;VALUE=DATE:${dateValue(event.date)}`,
      `DTEND;VALUE=DATE:${dateValue(addDays(event.endDate ?? event.date, 1))}`,
    );
  } else {
    const start = zonedMs(event.date, event.time, opts.timeZone);
    const end = start + (event.minutes ?? DEFAULT_MINUTES) * MINUTE_MS;
    lines.push(`DTSTART:${utcStamp(start)}`, `DTEND:${utcStamp(end)}`);
  }
  lines.push(`SUMMARY:${escapeText(event.summary)}`);
  if (event.description !== undefined) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  lines.push(`X-SMUTJE-KIND:${event.kind}`, `X-SMUTJE-ID:${escapeText(event.id)}`);
  if (event.alarmMinutes !== undefined) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `TRIGGER:-PT${String(event.alarmMinutes)}M`,
      `DESCRIPTION:${escapeText(calendarTexts.cookStart)}`,
      'END:VALARM',
    );
  }
  lines.push('END:VEVENT');
  return lines;
}

/** A whole calendar with CRLF line ends; `stamp` is an ISO timestamp (the time of the answer). */
export function writeIcs(
  events: readonly IcsEvent[],
  opts: { timeZone: string; stamp: string; calendarName: string },
): string {
  const stampLine = `DTSTAMP:${utcStamp(Date.parse(opts.stamp))}`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Smutje//Smutje//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(opts.calendarName)}`,
    ...events.flatMap((event) => eventLines(event, { timeZone: opts.timeZone, stampLine })),
    'END:VCALENDAR',
  ];
  return lines.map((line) => foldLine(line) + CRLF).join('');
}

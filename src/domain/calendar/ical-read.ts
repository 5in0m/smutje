// Reads iCalendar text (RFC 5545) into simple events for special days: unfolding, few properties, whole days and times in the household's zone, simple repeats; pure, with hard limits (T5, P13, ADR-023, ADR-024).
import type { OccasionType } from '../model/schema.ts';
import { addDays } from '../model/week.ts';
import { FALLBACK_OCCASION_TYPE } from '../model/occasion-types.ts';
import { offsetAt, zonedMs } from './ical-write.ts';

export const ICS_LIMITS = { maxBytes: 1_048_576, maxEvents: 2000, maxLine: 10_000 } as const;
// Optional fields may be `undefined`, so that the stored format (zod) fits in (T5).
export interface ParsedEvent {
  uid?: string | undefined;
  smutjeKey?: string | undefined;
  title: string;
  date: string;
  endDate?: string | undefined;
  time?: string | undefined;
  minutes?: number | undefined;
  repeat: 'once' | 'yearly' | 'weekly';
}
export type SkipReason = 'no-title' | 'no-start' | 'cancelled' | 'bad-date' | 'line-too-long';
export type ParseResult =
  | { events: ParsedEvent[]; skipped: { reason: SkipReason; title?: string }[]; simplified: number }
  | { error: 'not-ical' | 'too-many' };

const MAX_TITLE = 80;
const MAX_UID = 500;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MIN_MINUTES = 5;
const MAX_MINUTES = 1440;
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

interface Property {
  name: string;
  params: Map<string, string>;
  value: string;
}

/** RFC 5545 §3.1: lines that begin with a space or tab continue the line before. */
function unfold(text: string): string[] {
  const lines: string[] = [];
  for (const raw of text.split(/\r\n|\n|\r/)) {
    const last = lines.length - 1;
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && last >= 0) {
      lines[last] = `${lines[last] ?? ''}${raw.slice(1)}`;
    } else lines.push(raw);
  }
  return lines;
}

/** `NAME;PARAM=a;PARAM2="b:c":value`; a colon inside quotes belongs to the parameter. */
function parseLine(line: string): Property | undefined {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') quoted = !quoted;
    else if (char === ':' && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon < 1) return undefined;
  const [name = '', ...rawParams] = line.slice(0, colon).split(';');
  const params = new Map<string, string>();
  for (const param of rawParams) {
    const eq = param.indexOf('=');
    if (eq < 1) continue;
    params.set(param.slice(0, eq).toUpperCase(), param.slice(eq + 1).replace(/^"|"$/g, ''));
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

/** RFC 5545 §3.3.11 the other way round: `\\`, `\;`, `\,`, `\n`. */
export function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

/** A title as it is read: unescaped, one line, at most 80 characters (ends with „…“ when cut). */
export function shortTitle(value: string): string {
  const title = unescapeText(value).replace(/\s+/g, ' ').trim();
  const chars = Array.from(title);
  return chars.length <= MAX_TITLE ? title : `${chars.slice(0, MAX_TITLE - 1).join('')}…`;
}

const pad = (n: number): string => String(n).padStart(2, '0');
const isoDate = (y: number, m: number, d: number): string =>
  `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;

function knownZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The wall clock of `timeZone` at the instant `ms`. */
export function wallOf(ms: number, timeZone: string): { date: string; time: string } {
  const wall = new Date(ms + offsetAt(ms, timeZone));
  return {
    date: isoDate(wall.getUTCFullYear(), wall.getUTCMonth() + 1, wall.getUTCDate()),
    time: `${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`,
  };
}

interface Moment {
  date: string;
  time?: string;
  ms: number; // the instant; for a whole day midnight UTC of that day
}

/** A DATE or DATE-TIME (RFC 5545 §3.3.4, §3.3.5) as household time; undefined if it is none. */
function readMoment(prop: Property, timeZone: string): Moment | undefined {
  const value = prop.value.trim();
  const day = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (day !== null || prop.params.get('VALUE') === 'DATE') {
    if (day === null) return undefined;
    const [y, m, d] = [Number(day[1]), Number(day[2]), Number(day[3])];
    const ms = Date.UTC(y, m - 1, d);
    const check = new Date(ms);
    if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return undefined;
    return { date: isoDate(y, m, d), ms };
  }
  const stamp = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (stamp === null) return undefined;
  const [y, mo, d, h, mi, s] = stamp.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 60) return undefined;
  const local = { date: isoDate(y, mo, d), time: `${pad(h)}:${pad(mi)}` };
  if (Number.isNaN(Date.parse(local.date))) return undefined;
  let ms: number;
  if (stamp[7] === 'Z') ms = Date.UTC(y, mo - 1, d, h, mi);
  else {
    const zone = prop.params.get('TZID');
    ms = zonedMs(local.date, local.time, zone !== undefined && knownZone(zone) ? zone : timeZone);
  }
  return { ...wallOf(ms, timeZone), ms };
}

/** RFC 5545 §3.3.6: `P#W`, `P#DT#H#M#S`; in minutes, undefined if it is none. */
function durationMinutes(value: string): number | undefined {
  const match = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    value.trim(),
  );
  if (match === null || value.trim() === 'P') return undefined;
  const [w = 0, d = 0, h = 0, m = 0] = match
    .slice(1, 5)
    .map((n: string | undefined) => Number(n ?? 0));
  return ((w * 7 + d) * 24 + h) * 60 + m;
}

/** `yearly`, `weekly` or, for any other rule, `once` with `simplified`. */
function readRepeat(
  rule: string,
  start: Moment,
): { repeat: ParsedEvent['repeat']; simple: boolean } {
  const parts = new Map<string, string>();
  for (const part of rule.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) parts.set(part.slice(0, eq).toUpperCase(), part.slice(eq + 1).toUpperCase());
  }
  const interval = parts.get('INTERVAL');
  const known = new Set(['FREQ', 'INTERVAL', 'WKST', 'BYMONTH', 'BYMONTHDAY', 'BYDAY']);
  const plain = [...parts.keys()].every((key) => known.has(key)) && (interval ?? '1') === '1';
  const [, month, day] = start.date.split('-').map(Number);
  if (plain && parts.get('FREQ') === 'YEARLY' && !parts.has('BYDAY')) {
    const monthOk = (parts.get('BYMONTH') ?? String(month)) === String(month);
    const dayOk = (parts.get('BYMONTHDAY') ?? String(day)) === String(day);
    if (monthOk && dayOk) return { repeat: 'yearly', simple: true };
  }
  if (
    plain &&
    parts.get('FREQ') === 'WEEKLY' &&
    !parts.has('BYMONTH') &&
    !parts.has('BYMONTHDAY')
  ) {
    const byDay = parts.get('BYDAY');
    const weekday = WEEKDAYS[new Date(Date.parse(start.date)).getUTCDay()];
    if (byDay === undefined || byDay === weekday) return { repeat: 'weekly', simple: true };
  }
  return { repeat: 'once', simple: false };
}

type Read = { event: ParsedEvent; simplified: boolean } | { reason: SkipReason; title?: string };

function readEvent(props: readonly Property[], timeZone: string): Read {
  const first = (name: string): Property | undefined => props.find((p) => p.name === name);
  const summary = first('SUMMARY');
  const title = summary === undefined ? '' : shortTitle(summary.value);
  const named = title === '' ? {} : { title };
  if (first('STATUS')?.value.trim().toUpperCase() === 'CANCELLED') {
    return { reason: 'cancelled', ...named };
  }
  if (title === '') return { reason: 'no-title' };
  const startProp = first('DTSTART');
  if (startProp === undefined) return { reason: 'no-start', title };
  const start = readMoment(startProp, timeZone);
  if (start === undefined) return { reason: 'bad-date', title };
  const event: ParsedEvent = { title, date: start.date, repeat: 'once' };
  const endProp = first('DTEND');
  const end = endProp === undefined ? undefined : readMoment(endProp, timeZone);
  const durationProp = first('DURATION');
  const duration = durationProp === undefined ? undefined : durationMinutes(durationProp.value);
  if (start.time === undefined) {
    const days =
      end !== undefined
        ? Math.round((end.ms - start.ms) / DAY_MS)
        : duration !== undefined
          ? Math.floor(duration / MAX_MINUTES)
          : 1;
    if (days > 1) event.endDate = addDays(start.date, days - 1);
  } else {
    event.time = start.time;
    const minutes = end !== undefined ? Math.round((end.ms - start.ms) / MINUTE_MS) : duration;
    if (minutes !== undefined && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES) {
      event.minutes = minutes;
    }
  }
  const rule = first('RRULE');
  let simplified = false;
  if (rule !== undefined) {
    const { repeat, simple } = readRepeat(rule.value, start);
    event.repeat = repeat;
    simplified = !simple;
  }
  const uid = first('UID')?.value.trim();
  if (uid !== undefined && uid !== '' && uid.length <= MAX_UID) {
    event.uid = uid;
    const kind = first('X-SMUTJE-KIND')?.value.trim();
    if (uid.endsWith('@smutje') && kind !== undefined && kind !== '') {
      event.smutjeKey = uid.slice(0, -'@smutje'.length);
    }
  }
  return { event, simplified };
}

/** The events of a calendar; `timeZone` is the household's, in which times are read. */
export function parseIcs(text: string, opts: { timeZone: string }): ParseResult {
  const lines = unfold(text);
  if (!lines.some((line) => line.trim().toUpperCase() === 'BEGIN:VCALENDAR')) {
    return { error: 'not-ical' };
  }
  const count = lines.filter((line) => line.trim().toUpperCase() === 'BEGIN:VEVENT').length;
  if (count > ICS_LIMITS.maxEvents) return { error: 'too-many' };
  const events: ParsedEvent[] = [];
  const skipped: { reason: SkipReason; title?: string }[] = [];
  let simplified = 0;
  let props: Property[] | undefined;
  let tooLong = false;
  let depth = 0; // components inside the event (VALARM)
  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === 'BEGIN:VEVENT' && props === undefined) {
      props = [];
      tooLong = false;
      depth = 0;
      continue;
    }
    if (props === undefined) continue;
    if (upper === 'END:VEVENT' && depth === 0) {
      if (tooLong) skipped.push({ reason: 'line-too-long' });
      else {
        const read = readEvent(props, opts.timeZone);
        if ('event' in read) {
          events.push(read.event);
          if (read.simplified) simplified += 1;
        } else skipped.push(read);
      }
      props = undefined;
      continue;
    }
    if (upper.startsWith('BEGIN:')) depth += 1;
    else if (upper.startsWith('END:')) depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      if (line.length > ICS_LIMITS.maxLine) tooLong = true;
      else {
        const prop = parseLine(line);
        if (prop !== undefined) props.push(prop);
      }
    }
  }
  return { events, skipped, simplified };
}

/** The first kind with a `match` word in the title (lower case), else `eigener`. */
export function guessOccasionType(title: string, types: readonly OccasionType[]): string {
  const lower = title.toLocaleLowerCase('de');
  const found = types.find((type) => type.match.some((word) => lower.includes(word)));
  return found?.id ?? FALLBACK_OCCASION_TYPE;
}

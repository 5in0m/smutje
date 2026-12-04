// Google Calendar API v3 for the own calendar „Smutje“: create it, list changes with a sync token (all pages, 410 = start anew), insert, patch, delete; events to and from Google with the key in `extendedProperties.private` (T6, P13, ADR-023, ADR-040).
import { z } from 'zod';
import { wallOf } from '../../domain/calendar/ical-read.ts';
import { zonedMs, type IcsEvent } from '../../domain/calendar/ical-write.ts';
import { DEFAULT_EVENT_MINUTES, type RemoteEvent } from '../../domain/calendar/sync.ts';
import { addDays } from '../../domain/model/week.ts';
import type { GoogleResult } from '../../domain/ports.ts';
import { failureOf, googleRequest, type GoogleFetch } from './http.ts';

export const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const MINUTE_MS = 60_000;
/** Google takes at most 40320 minutes (4 weeks) for a reminder. */
const MAX_REMINDER = 40_320;
/** A full list of the window fits in a few pages; more is cut off rather than looping. */
const MAX_PAGES = 20;

const moment = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dateTime: z.string().max(40).optional(),
});
/** Read loosely: a foreign format; a deleted event may carry only its id. */
const eventSchema = z.object({
  id: z.string().min(1).max(1100),
  etag: z.string().max(200).optional(),
  status: z.string().max(20).optional(),
  summary: z.string().max(1000).optional(),
  start: moment.optional(),
  end: moment.optional(),
  extendedProperties: z.object({ private: z.record(z.string(), z.string()).optional() }).optional(),
});
const listSchema = z.object({
  items: z.array(z.unknown()).max(2500).optional(),
  nextPageToken: z.string().max(2000).optional(),
  nextSyncToken: z.string().max(2000).optional(),
});
const idSchema = z.object({
  id: z.string().min(1).max(1100),
  etag: z.string().max(200).optional(),
});

const eventsUrl = (calendarId: string) =>
  `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`;

/** The event as Google takes it; all-day with an end the day after, a timed one in the household's zone. */
export function googleEventOf(event: IcsEvent, timeZone: string): Record<string, unknown> {
  let start: Record<string, string>;
  let end: Record<string, string>;
  if (event.time === undefined) {
    start = { date: event.date };
    end = { date: addDays(event.endDate ?? event.date, 1) };
  } else {
    const ms = zonedMs(event.date, event.time, timeZone);
    const endMs = ms + (event.minutes ?? DEFAULT_EVENT_MINUTES) * MINUTE_MS;
    start = { dateTime: new Date(ms).toISOString(), timeZone };
    end = { dateTime: new Date(endMs).toISOString(), timeZone };
  }
  // Always without the calendar's default reminders; the cook alarm only when it is set.
  const overrides =
    event.alarmMinutes === undefined
      ? []
      : [{ method: 'popup', minutes: Math.min(event.alarmMinutes, MAX_REMINDER) }];
  return {
    summary: event.summary,
    description: event.description ?? '',
    start,
    end,
    extendedProperties: { private: { smutjeKey: event.key } },
    reminders: { useDefault: false, overrides },
  };
}

/** A Google event as household time; undefined if it cannot be read. */
export function remoteEventOf(item: unknown, timeZone: string): RemoteEvent | undefined {
  const parsed = eventSchema.safeParse(item);
  if (!parsed.success) return undefined;
  const e = parsed.data;
  const key = e.extendedProperties?.private?.['smutjeKey'];
  const base = { remoteId: e.id, etag: e.etag ?? '', ...(key === undefined ? {} : { key }) };
  if (e.status === 'cancelled') {
    return { ...base, start: { date: '1970-01-01' }, summary: '', deleted: true };
  }
  const summary = e.summary ?? '';
  if (e.start?.date !== undefined) {
    return { ...base, start: { date: e.start.date }, summary, deleted: false };
  }
  const startMs = Date.parse(e.start?.dateTime ?? '');
  if (Number.isNaN(startMs)) return undefined;
  const endMs = Date.parse(e.end?.dateTime ?? '');
  const wall = wallOf(startMs, timeZone);
  return {
    ...base,
    start: wall,
    ...(Number.isNaN(endMs) || endMs <= startMs
      ? {}
      : { minutes: Math.round((endMs - startMs) / MINUTE_MS) }),
    summary,
    deleted: false,
  };
}

export async function createCalendar(
  fetch: GoogleFetch,
  token: string,
  input: { summary: string; timeZone: string },
): Promise<GoogleResult<{ id: string }>> {
  const answer = await googleRequest(fetch, {
    method: 'POST',
    url: `${CALENDAR_API}/calendars`,
    token,
    json: input,
  });
  if (!answer.ok) return answer;
  if (answer.status !== 200) return { ok: false, reason: failureOf(answer.status, answer.json) };
  const parsed = idSchema.safeParse(answer.json);
  return parsed.success
    ? { ok: true, value: { id: parsed.data.id } }
    : { ok: false, reason: 'bad-answer' };
}

export async function listEvents(
  fetch: GoogleFetch,
  token: string,
  calendarId: string,
  input: { syncToken: string } | { timeMin: string; timeMax: string },
  timeZone: string,
): Promise<GoogleResult<{ events: RemoteEvent[]; nextSyncToken: string }>> {
  const events: RemoteEvent[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ showDeleted: 'true', maxResults: '2500' });
    if ('syncToken' in input) params.set('syncToken', input.syncToken);
    else {
      params.set('timeMin', input.timeMin);
      params.set('timeMax', input.timeMax);
    }
    if (pageToken !== undefined) params.set('pageToken', pageToken);
    const answer = await googleRequest(fetch, {
      method: 'GET',
      url: `${eventsUrl(calendarId)}?${params.toString()}`,
      token,
    });
    if (!answer.ok) return answer;
    if (answer.status !== 200) return { ok: false, reason: failureOf(answer.status, answer.json) };
    const parsed = listSchema.safeParse(answer.json);
    if (!parsed.success) return { ok: false, reason: 'bad-answer' };
    for (const item of parsed.data.items ?? []) {
      const event = remoteEventOf(item, timeZone);
      if (event !== undefined) events.push(event);
    }
    if (parsed.data.nextSyncToken !== undefined) {
      return { ok: true, value: { events, nextSyncToken: parsed.data.nextSyncToken } };
    }
    pageToken = parsed.data.nextPageToken;
    if (pageToken === undefined) return { ok: false, reason: 'bad-answer' };
  }
  return { ok: false, reason: 'bad-answer' };
}

export async function insertEvent(
  fetch: GoogleFetch,
  token: string,
  calendarId: string,
  event: IcsEvent,
  timeZone: string,
): Promise<GoogleResult<{ remoteId: string; etag: string }>> {
  const answer = await googleRequest(fetch, {
    method: 'POST',
    url: eventsUrl(calendarId),
    token,
    json: googleEventOf(event, timeZone),
  });
  if (!answer.ok) return answer;
  if (answer.status !== 200) return { ok: false, reason: failureOf(answer.status, answer.json) };
  const parsed = idSchema.safeParse(answer.json);
  if (!parsed.success) return { ok: false, reason: 'bad-answer' };
  return { ok: true, value: { remoteId: parsed.data.id, etag: parsed.data.etag ?? '' } };
}

export async function patchEvent(
  fetch: GoogleFetch,
  token: string,
  calendarId: string,
  remoteId: string,
  event: IcsEvent,
  timeZone: string,
): Promise<GoogleResult<{ etag: string }>> {
  const answer = await googleRequest(fetch, {
    method: 'PATCH',
    url: `${eventsUrl(calendarId)}/${encodeURIComponent(remoteId)}`,
    token,
    // A patch also brings an event back that someone deleted outside.
    json: { ...googleEventOf(event, timeZone), status: 'confirmed' },
  });
  if (!answer.ok) return answer;
  if (answer.status !== 200) return { ok: false, reason: failureOf(answer.status, answer.json) };
  const parsed = idSchema.safeParse(answer.json);
  return parsed.success
    ? { ok: true, value: { etag: parsed.data.etag ?? '' } }
    : { ok: false, reason: 'bad-answer' };
}

export async function deleteEvent(
  fetch: GoogleFetch,
  token: string,
  calendarId: string,
  remoteId: string,
): Promise<GoogleResult<null>> {
  const answer = await googleRequest(fetch, {
    method: 'DELETE',
    url: `${eventsUrl(calendarId)}/${encodeURIComponent(remoteId)}`,
    token,
  });
  if (!answer.ok) return answer;
  if (
    answer.status === 204 ||
    answer.status === 200 ||
    answer.status === 404 ||
    answer.status === 410
  ) {
    return { ok: true, value: null };
  }
  return { ok: false, reason: failureOf(answer.status, answer.json) };
}

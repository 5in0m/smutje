// Tests the calendar fetcher with an invented fetch; never calls a real calendar (T5).
import { describe, expect, it } from 'vitest';
import { CALENDAR_OPTIONS, createCalendarFetcher } from './calendar.ts';
import type { SafeFetchOptions, SafeFetchResult } from './safe-fetch.ts';

function fetcher(result: SafeFetchResult) {
  const calls: { url: string; options: SafeFetchOptions }[] = [];
  const calendars = createCalendarFetcher((url, options) => {
    calls.push({ url, options });
    return Promise.resolve(result);
  });
  return { calendars, calls };
}

const ok = (status = 200): SafeFetchResult => ({
  ok: true,
  status,
  url: 'https://kalender.example.invalid/a.ics',
  contentType: 'text/calendar; charset=utf-8',
  body: new TextEncoder().encode('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'),
});

describe('createCalendarFetcher', () => {
  it('returns the text with https only, 5 redirects, 10 s and 1 MB', async () => {
    const { calendars, calls } = fetcher(ok());
    expect(await calendars.fetchCalendar('https://kalender.example.invalid/a.ics')).toEqual({
      ok: true,
      text: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n',
    });
    expect(calls[0]?.options).toBe(CALENDAR_OPTIONS);
    expect(CALENDAR_OPTIONS).toMatchObject({
      allowHttp: false,
      maxRedirects: 5,
      timeoutMs: 10_000,
      maxBytes: 1_048_576,
    });
  });

  it('maps failures to fetch or too-large', async () => {
    expect(await fetcher(ok(404)).calendars.fetchCalendar('https://x.invalid')).toEqual({
      ok: false,
      reason: 'fetch',
    });
    const big = fetcher({ ok: false, reason: 'too-large' });
    expect(await big.calendars.fetchCalendar('https://x.invalid')).toEqual({
      ok: false,
      reason: 'too-large',
    });
    const blocked = fetcher({ ok: false, reason: 'blocked-address' });
    expect(await blocked.calendars.fetchCalendar('https://x.invalid')).toEqual({
      ok: false,
      reason: 'fetch',
    });
  });
});

// Fetches a subscribed calendar for special days: https only, public addresses, 5 redirects, 10 s, 1 MB; any answer but 200 counts as `fetch` (T5, ARCHITECTURE.md §11, ADR-030).
import { ICS_LIMITS } from '../../domain/calendar/ical-read.ts';
import type { CalendarFetcher } from '../../domain/ports.ts';
import {
  safeFetch,
  type SafeFetchDeps,
  type SafeFetchOptions,
  type SafeFetchResult,
} from './safe-fetch.ts';
import { decodeBody } from './text.ts';

export const CALENDAR_OPTIONS: SafeFetchOptions = {
  method: 'GET',
  headers: { Accept: 'text/calendar,text/plain;q=0.9,*/*;q=0.5' },
  allowHttp: false,
  maxRedirects: 5,
  timeoutMs: 10_000,
  maxBytes: ICS_LIMITS.maxBytes,
};

export function createCalendarFetcher(
  fetch: (
    url: string,
    options: SafeFetchOptions,
    deps?: SafeFetchDeps,
  ) => Promise<SafeFetchResult> = safeFetch,
): CalendarFetcher {
  return {
    async fetchCalendar(url) {
      const result = await fetch(url, CALENDAR_OPTIONS);
      if (!result.ok)
        return { ok: false, reason: result.reason === 'too-large' ? 'too-large' : 'fetch' };
      if (result.status !== 200) return { ok: false, reason: 'fetch' };
      return { ok: true, text: decodeBody(result.body, result.contentType) };
    },
  };
}

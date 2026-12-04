// Calendar over HTTP: the feed for calendar apps with the key in the address (only `calendar:read`, options of the key), and the .ics file of a range or one item with a session (T2, P13, ADR-023, ADR-032).
import {
  calendarEvents,
  calendarItemEvent,
  calendarText,
  feedRange,
  MAX_EXPORT_DAYS,
  rangeDays,
} from '../../app/calendar.ts';
import { getSettings } from '../../app/settings.ts';
import {
  CALENDAR_WINDOW,
  calendarOptionsSchema,
  type CalendarOptions,
} from '../../domain/calendar/options.ts';
import { addDays } from '../../domain/model/week.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import { todayIn } from '../data.ts';
import type { ApiRequest, ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };
const forbidden: ApiResponse = { status: 403, body: { error: 'forbidden' } };
const notFound: ApiResponse = { status: 404, body: { error: 'not-found' } };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ITEM_KEY = /^(meal|trip)-[0-9a-f-]{36}(-\d{4}-\d{2}-\d{2})?$/;
const encoder = new TextEncoder();

function ics(text: string, filename?: string): ApiResponse {
  return {
    status: 200,
    body: encoder.encode(text),
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(filename === undefined
        ? {}
        : { 'Content-Disposition': `attachment; filename="${filename}"` }),
    },
  };
}

const validDate = (value: string | null): value is string =>
  value !== null && DATE.test(value) && !Number.isNaN(Date.parse(value));

/** Details and alarm from the query; categories only when asked for. */
function optionsOf(query: URLSearchParams, withCategories: boolean): CalendarOptions | undefined {
  const categories = withCategories
    ? (query.get('categories') ?? '').split(',').filter((c) => c !== '')
    : ['meals'];
  const parsed = calendarOptionsSchema.safeParse({
    categories,
    details: query.get('details') ?? 'title',
    cookAlarm: query.get('cookAlarm') === '1',
  });
  return parsed.success ? parsed.data : undefined;
}

export function calendarRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  /** The day as `JJJJ-MM-TT`; tests hand in a fixed one, else today in the household's time zone. */
  today?: () => string;
}): Route[] {
  const store = options.documents;
  const now = options.now ?? (() => new Date().toISOString());
  const today = (): string => options.today?.() ?? todayIn(getSettings(store).timeZone);

  function exportRange(request: ApiRequest): ApiResponse {
    const from = request.query.get('from');
    const to = request.query.get('to');
    const chosen = optionsOf(request.query, true);
    if (!validDate(from) || !validDate(to) || to < from || chosen === undefined) return badRequest;
    if (rangeDays(from, to) > MAX_EXPORT_DAYS) return { status: 400, body: { error: 'range' } };
    const events = calendarEvents(store, { from, to, options: chosen });
    return ics(calendarText(store, events, now()), `smutje-${from}-${to}.ics`);
  }

  function exportItem(request: ApiRequest, key: string): ApiResponse {
    const chosen = optionsOf(request.query, false);
    if (!ITEM_KEY.test(key) || chosen === undefined) return badRequest;
    const event = calendarItemEvent(store, key, chosen);
    if (event === undefined) return notFound;
    return ics(calendarText(store, [event], now()), `smutje-${key}.ics`);
  }

  return [
    {
      method: 'GET',
      pattern: '/api/calendar/feed.ics',
      scope: 'calendar:read',
      keyInQuery: true,
      handler: (request) => {
        const key = request.session?.key;
        if (key === undefined) return unauthorized;
        if (key.options === undefined) return forbidden;
        const range = feedRange(today(), CALENDAR_WINDOW);
        // Special days a year ahead, the rest in the usual window (T3, ADR-024).
        const occasionTo = addDays(today(), CALENDAR_WINDOW.occasionDays);
        const events = calendarEvents(store, { ...range, occasionTo, options: key.options });
        return ics(calendarText(store, events, now()));
      },
    },
    {
      method: 'GET',
      pattern: '/api/calendar/export.ics',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const item = request.query.get('item');
        return item === null ? exportRange(request) : exportItem(request, item);
      },
    },
  ];
}

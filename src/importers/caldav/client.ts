// The CalDAV adapter behind the port `CaldavApi`: discover calendars (RFC 6764, RFC 4791), create „Smutje“ with MKCALENDAR, list changes with `sync-collection` (RFC 6578) or `calendar-query`, read contents with `calendar-multiget`, one file `<key>.ics` per event; tests hand in an invented fetch (T7, P13, ADR-023, ADR-041).
import { parseIcs } from '../../domain/calendar/ical-read.ts';
import { writeIcs, type IcsEvent } from '../../domain/calendar/ical-write.ts';
import type { RemoteEvent } from '../../domain/calendar/sync.ts';
import { calendarTexts } from '../../domain/calendar/texts.ts';
import type {
  CaldavAccess,
  CaldavApi,
  CaldavCalendar,
  CaldavListing,
  CaldavResult,
} from '../../domain/ports.ts';
import { safeFetch } from '../fetch/safe-fetch.ts';
import { absolute, davRequest, failureOf, xmlText, type DavFetch } from './http.ts';
import {
  attributeOf,
  children,
  errorNames,
  has,
  hrefIn,
  readMultistatus,
  textOf,
  type Multistatus,
} from './xml.ts';

const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"';
const HEAD = '<?xml version="1.0" encoding="utf-8"?>';
/** Contents per `calendar-multiget`; a full first listing takes a few of them. */
const MULTIGET_CHUNK = 100;
const MAX_NAME = 200;
/** Paths tried for a new calendar „Smutje“ when one is taken already. */
const NEW_CALENDAR_TRIES = 5;

const withSlash = (url: string): string => (url.endsWith('/') ? url : `${url}/`);
const sameCollection = (a: string, b: string): boolean => withSlash(a) === withSlash(b);
const bad = { ok: false as const, reason: 'bad-response' as const };

/** `20261202T100000Z` from an ISO instant. */
const utc = (iso: string): string =>
  new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

async function propfind(
  fetch: DavFetch,
  access: CaldavAccess,
  url: string,
  depth: '0' | '1',
  props: string,
): Promise<CaldavResult<{ multistatus: Multistatus; url: string }>> {
  const answer = await davRequest(fetch, access, {
    method: 'PROPFIND',
    url,
    depth,
    xml: `${HEAD}<d:propfind ${NS}><d:prop>${props}</d:prop></d:propfind>`,
  });
  if (!answer.ok) return answer;
  if (answer.status !== 207) return { ok: false, reason: failureOf(answer.status) };
  const multistatus = readMultistatus(answer.text);
  return multistatus === undefined ? bad : { ok: true, value: { multistatus, url: answer.url } };
}

/** The `href` of the first response that has the property. */
function firstHref(found: { multistatus: Multistatus; url: string }, prop: string) {
  for (const response of found.multistatus.responses) {
    const href = hrefIn(response.props.get(prop));
    if (href !== undefined) return absolute(href, found.url);
  }
  return undefined;
}

function calendarsOf(found: { multistatus: Multistatus; url: string }): CaldavCalendar[] {
  const calendars: CaldavCalendar[] = [];
  for (const response of found.multistatus.responses) {
    const isCalendar = has(response.props.get('resourcetype'), 'calendar');
    if (!isCalendar) continue;
    const set = response.props.get('supported-calendar-component-set');
    // Without the property the calendar takes every component (RFC 4791 §5.2.3).
    const events =
      set === undefined || children(set, 'comp').some((c) => attributeOf(c, 'name') === 'VEVENT');
    const href = absolute(response.href, found.url);
    if (!events || href === undefined) continue;
    const name = textOf(response.props.get('displayname')).trim().slice(0, MAX_NAME);
    calendars.push({ href: withSlash(href), name: name === '' ? href : name });
  }
  return calendars;
}

export async function discover(
  fetch: DavFetch,
  access: CaldavAccess,
): Promise<CaldavResult<{ home: string; calendars: CaldavCalendar[] }>> {
  const principalProp = '<d:current-user-principal/>';
  let start = await propfind(fetch, access, access.url, '0', principalProp);
  let principal = start.ok ? firstHref(start.value, 'current-user-principal') : undefined;
  if (principal === undefined && (start.ok || start.reason === 'not-found')) {
    // RFC 6764 §5: the server's entry point.
    const wellKnown = absolute('/.well-known/caldav', access.url);
    if (wellKnown === undefined) return bad;
    start = await propfind(fetch, access, wellKnown, '0', principalProp);
    principal = start.ok ? firstHref(start.value, 'current-user-principal') : undefined;
  }
  if (!start.ok) return start;
  if (principal === undefined) return bad;
  const homeFound = await propfind(fetch, access, principal, '0', '<c:calendar-home-set/>');
  if (!homeFound.ok) return homeFound;
  const home = firstHref(homeFound.value, 'calendar-home-set');
  if (home === undefined) return bad;
  const listed = await propfind(
    fetch,
    access,
    home,
    '1',
    '<d:resourcetype/><d:displayname/><c:supported-calendar-component-set/>',
  );
  if (!listed.ok) return listed;
  return { ok: true, value: { home: withSlash(home), calendars: calendarsOf(listed.value) } };
}

export async function createCalendar(
  fetch: DavFetch,
  access: CaldavAccess,
  home: string,
  name: string,
): Promise<CaldavResult<CaldavCalendar>> {
  const body =
    `${HEAD}<c:mkcalendar ${NS}><d:set><d:prop><d:displayname>${xmlText(name)}</d:displayname>` +
    '<c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>' +
    '</d:prop></d:set></c:mkcalendar>';
  for (let n = 1; n <= NEW_CALENDAR_TRIES; n += 1) {
    const href = new URL(n === 1 ? 'smutje/' : `smutje-${String(n)}/`, withSlash(home)).href;
    const answer = await davRequest(fetch, access, { method: 'MKCALENDAR', url: href, xml: body });
    if (!answer.ok) return answer;
    if (answer.status === 201) return { ok: true, value: { href, name } };
    // 405: something is there already; try the next path.
    if (answer.status !== 405) return { ok: false, reason: failureOf(answer.status) };
  }
  return bad;
}

type Entry = { url: string; etag: string } | { url: string; deleted: true };

function entriesOf(found: Multistatus, base: string, calendar: string): Entry[] {
  const entries: Entry[] = [];
  for (const response of found.responses) {
    const url = absolute(response.href, base);
    if (url === undefined || sameCollection(url, calendar)) continue;
    if (response.status === 404) entries.push({ url, deleted: true });
    else {
      const etag = textOf(response.props.get('getetag')).trim();
      if (etag !== '') entries.push({ url, etag });
    }
  }
  return entries;
}

type Listed = CaldavResult<{ entries: Entry[]; full: boolean; syncToken?: string }>;

async function syncCollection(
  fetch: DavFetch,
  access: CaldavAccess,
  calendar: string,
  token: string | null,
): Promise<Listed | 'unsupported' | 'token'> {
  const answer = await davRequest(fetch, access, {
    method: 'REPORT',
    url: calendar,
    depth: '0',
    xml:
      `${HEAD}<d:sync-collection ${NS}><d:sync-token>${xmlText(token ?? '')}</d:sync-token>` +
      '<d:sync-level>1</d:sync-level><d:prop><d:getetag/></d:prop></d:sync-collection>',
  });
  if (!answer.ok) return answer;
  if (answer.status === 401 || answer.status === 404) {
    return { ok: false, reason: failureOf(answer.status) };
  }
  if (answer.status !== 207) {
    if (token !== null && errorNames(answer.text).includes('valid-sync-token')) return 'token';
    return 'unsupported';
  }
  const found = readMultistatus(answer.text);
  if (found === undefined) return bad;
  return {
    ok: true,
    value: {
      entries: entriesOf(found, answer.url, calendar),
      full: token === null,
      ...(found.syncToken === undefined ? {} : { syncToken: found.syncToken }),
    },
  };
}

async function calendarQuery(
  fetch: DavFetch,
  access: CaldavAccess,
  calendar: string,
  window: { timeMin: string; timeMax: string },
): Promise<Listed> {
  const answer = await davRequest(fetch, access, {
    method: 'REPORT',
    url: calendar,
    depth: '1',
    xml:
      `${HEAD}<c:calendar-query ${NS}><d:prop><d:getetag/></d:prop><c:filter>` +
      '<c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">' +
      `<c:time-range start="${utc(window.timeMin)}" end="${utc(window.timeMax)}"/>` +
      '</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>',
  });
  if (!answer.ok) return answer;
  if (answer.status !== 207) return { ok: false, reason: failureOf(answer.status) };
  const found = readMultistatus(answer.text);
  if (found === undefined) return bad;
  return { ok: true, value: { entries: entriesOf(found, answer.url, calendar), full: true } };
}

/** The first event of a calendar file as household time; undefined if it holds none. */
export function remoteEventOfIcs(
  text: string,
  remoteId: string,
  etag: string,
  timeZone: string,
): RemoteEvent | undefined {
  const parsed = parseIcs(text, { timeZone });
  if ('error' in parsed) return undefined;
  const event = parsed.events[0];
  if (event === undefined) return undefined;
  return {
    remoteId,
    etag,
    ...(event.smutjeKey === undefined ? {} : { key: event.smutjeKey }),
    start: { date: event.date, ...(event.time === undefined ? {} : { time: event.time }) },
    ...(event.minutes === undefined ? {} : { minutes: event.minutes }),
    summary: event.title,
    deleted: false,
  };
}

async function multiget(
  fetch: DavFetch,
  access: CaldavAccess,
  calendar: string,
  urls: readonly string[],
  timeZone: string,
): Promise<CaldavResult<RemoteEvent[]>> {
  const events: RemoteEvent[] = [];
  for (let i = 0; i < urls.length; i += MULTIGET_CHUNK) {
    const hrefs = urls
      .slice(i, i + MULTIGET_CHUNK)
      .map((url) => `<d:href>${xmlText(new URL(url).pathname)}</d:href>`)
      .join('');
    const answer = await davRequest(fetch, access, {
      method: 'REPORT',
      url: calendar,
      depth: '1',
      xml: `${HEAD}<c:calendar-multiget ${NS}><d:prop><d:getetag/><c:calendar-data/></d:prop>${hrefs}</c:calendar-multiget>`,
    });
    if (!answer.ok) return answer;
    if (answer.status !== 207) return { ok: false, reason: failureOf(answer.status) };
    const found = readMultistatus(answer.text);
    if (found === undefined) return bad;
    for (const response of found.responses) {
      const url = absolute(response.href, answer.url);
      const data = textOf(response.props.get('calendar-data'));
      if (url === undefined || data === '') continue;
      const etag = textOf(response.props.get('getetag')).trim();
      const event = remoteEventOfIcs(data, url, etag, timeZone);
      if (event !== undefined) events.push(event);
    }
  }
  return { ok: true, value: events };
}

export async function listChanges(
  fetch: DavFetch,
  access: CaldavAccess,
  calendar: string,
  input: {
    syncToken: string | null;
    known: ReadonlyMap<string, string>;
    timeMin: string;
    timeMax: string;
  },
  timeZone: string,
): Promise<CaldavResult<CaldavListing>> {
  let listed = await syncCollection(fetch, access, calendar, input.syncToken);
  // An old token: start anew (RFC 6578 §3.2).
  if (listed === 'token') listed = await syncCollection(fetch, access, calendar, null);
  if (listed === 'token' || listed === 'unsupported') {
    listed = await calendarQuery(fetch, access, calendar, input);
  }
  if (!listed.ok) return listed;
  const { entries, full } = listed.value;
  const deleted: RemoteEvent[] = [];
  const changed: string[] = [];
  for (const entry of entries) {
    if ('deleted' in entry) {
      deleted.push({
        remoteId: entry.url,
        etag: '',
        start: { date: '1970-01-01' },
        summary: '',
        deleted: true,
      });
    } else if (input.known.get(entry.url) !== entry.etag) changed.push(entry.url);
  }
  const read = await multiget(fetch, access, calendar, changed, timeZone);
  if (!read.ok) return read;
  return {
    ok: true,
    value: {
      events: [...read.value, ...deleted],
      full,
      present: full ? entries.filter((e) => !('deleted' in e)).map((e) => e.url) : [],
      ...(listed.value.syncToken === undefined ? {} : { syncToken: listed.value.syncToken }),
    },
  };
}

/** One event as a calendar object: no `METHOD` (RFC 4791 §4.1). */
export function calendarObject(event: IcsEvent, opts: { timeZone: string; stamp: string }): string {
  return writeIcs([event], { ...opts, calendarName: calendarTexts.calendarName }).replace(
    'METHOD:PUBLISH\r\n',
    '',
  );
}

export async function putEvent(
  fetch: DavFetch,
  access: CaldavAccess,
  url: string,
  event: IcsEvent,
  etag: string | null,
  opts: { timeZone: string; stamp: string },
): Promise<CaldavResult<{ etag: string }>> {
  const answer = await davRequest(fetch, access, {
    method: 'PUT',
    url,
    ics: calendarObject(event, opts),
    ...(etag === null ? { ifNoneMatch: '*' as const } : etag === '' ? {} : { ifMatch: etag }),
  });
  if (!answer.ok) return answer;
  if (answer.status < 200 || answer.status > 299) {
    return { ok: false, reason: failureOf(answer.status) };
  }
  // Without an ETag the next listing brings the new one; the shapes then agree.
  return { ok: true, value: { etag: answer.etag ?? '' } };
}

export async function deleteEvent(
  fetch: DavFetch,
  access: CaldavAccess,
  url: string,
  etag: string,
): Promise<CaldavResult<null>> {
  const answer = await davRequest(fetch, access, {
    method: 'DELETE',
    url,
    ...(etag === '' ? {} : { ifMatch: etag }),
  });
  if (!answer.ok) return answer;
  if ((answer.status >= 200 && answer.status <= 299) || answer.status === 404) {
    return { ok: true, value: null };
  }
  return { ok: false, reason: failureOf(answer.status) };
}

export function createCaldavApi(options: { fetch?: DavFetch } = {}): CaldavApi {
  const fetch = options.fetch ?? safeFetch;
  return {
    discover: (access) => discover(fetch, access),
    createCalendar: (access, home, name) => createCalendar(fetch, access, home, name),
    listChanges: (access, calendar, input, timeZone) =>
      listChanges(fetch, access, calendar, input, timeZone),
    putEvent: (access, url, event, etag, opts) => putEvent(fetch, access, url, event, etag, opts),
    deleteEvent: (access, url, etag) => deleteEvent(fetch, access, url, etag),
  };
}

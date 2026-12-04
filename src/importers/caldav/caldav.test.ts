// Tests the CalDAV adapter with an invented fetch and the invented answers in fixtures/ (iCloud and Nextcloud style, no real addresses); never calls a server (T7, ADR-041).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { IcsEvent } from '../../domain/calendar/ical-write.ts';
import type { CaldavAccess } from '../../domain/ports.ts';
import type { SafeFetchOptions, SafeFetchResult } from '../fetch/safe-fetch.ts';
import { caldavEventUrl } from '../../domain/calendar/connection.ts';
import { calendarObject, createCaldavApi } from './client.ts';
import type { DavFetch } from './http.ts';
import { decodeEntities, parseXml, readMultistatus } from './xml.ts';

const TZ = 'Europe/Berlin';
const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

const ICLOUD: CaldavAccess = {
  url: 'https://caldav.example.test',
  username: 'erfunden@example.test',
  password: 'erfunden-app-passwort',
  allowPrivateHost: false,
};
const NEXTCLOUD: CaldavAccess = {
  url: 'https://nas.local/remote.php/dav',
  username: 'haushalt',
  password: 'erfunden-geheim',
  allowPrivateHost: true,
};
const CAL = 'https://nas.local/remote.php/dav/calendars/haushalt/smutje/';

interface Answer {
  status: number;
  file?: string;
  text?: string;
  etag?: string;
}
interface Call {
  url: string;
  options: SafeFetchOptions;
}
function fakeFetch(answers: readonly Answer[]): { fetch: DavFetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: DavFetch = (url, options) => {
    calls.push({ url, options });
    const next = answers[calls.length - 1];
    if (next === undefined) return Promise.resolve({ ok: false, reason: 'network' });
    const text = next.file === undefined ? (next.text ?? '') : fixture(next.file);
    const result: SafeFetchResult = {
      ok: true,
      status: next.status,
      url,
      contentType: 'application/xml; charset=utf-8',
      body: new TextEncoder().encode(text),
      ...(next.etag === undefined ? {} : { etag: next.etag }),
    };
    return Promise.resolve(result);
  };
  return { fetch, calls };
}

const meal: IcsEvent = {
  key: 'meal-e1',
  kind: 'meal',
  id: 'e1',
  date: '2026-12-10',
  time: '18:00',
  minutes: 45,
  summary: 'Abendessen: Linsensuppe',
  description: 'Aus Smutje',
};
const window = { timeMin: '2026-11-04T00:00:00.000Z', timeMax: '2027-12-03T00:00:00.000Z' };

describe('XML', () => {
  it('rejects a DOCTYPE or ENTITY before parsing', () => {
    expect(parseXml(fixture('doctype.xml'))).toBeUndefined();
    expect(readMultistatus('<?xml version="1.0"?><!ENTITY x "y"><multistatus/>')).toBeUndefined();
  });

  it('decodes only the five built-in entities and character references', () => {
    expect(decodeEntities('A &amp; B &lt;&gt; &quot;&apos; &#13;&#x41; &nbsp; &b;')).toBe(
      'A & B <> "\' \rA &nbsp; &b;',
    );
    expect(decodeEntities('&amp;#13;')).toBe('&#13;');
  });

  it('rejects answers over 5 MB', () => {
    expect(parseXml(`<a>${'x'.repeat(5_000_001)}</a>`)).toBeUndefined();
  });
});

describe('CalDAV discover', () => {
  it('finds two calendars at iCloud style, only one with VEVENT, over principal and home', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 207, file: 'icloud-principal.xml' },
      { status: 207, file: 'icloud-home.xml' },
      { status: 207, file: 'icloud-calendars.xml' },
    ]);
    const found = await createCaldavApi({ fetch }).discover(ICLOUD);
    expect(found).toEqual({
      ok: true,
      value: {
        home: 'https://p01-caldav.example.test/1234567/calendars/',
        calendars: [
          {
            href: 'https://p01-caldav.example.test/1234567/calendars/home/',
            name: 'Zuhause & Familie',
          },
        ],
      },
    });
    expect(calls.map((c) => [c.options.method, c.url, c.options.headers?.['Depth']])).toEqual([
      ['PROPFIND', 'https://caldav.example.test', '0'],
      ['PROPFIND', 'https://caldav.example.test/1234567/principal/', '0'],
      ['PROPFIND', 'https://p01-caldav.example.test/1234567/calendars/', '1'],
    ]);
    // Basic auth in the header, never in the address; no home network exception without the switch.
    expect(calls[0]?.options.headers?.['Authorization']).toBe(
      `Basic ${Buffer.from('erfunden@example.test:erfunden-app-passwort').toString('base64')}`,
    );
    expect(calls.every((c) => !c.url.includes('passwort'))).toBe(true);
    expect(calls[0]?.options.allowPrivateHost).toBeUndefined();
  });

  it('asks /.well-known/caldav after a 404 and passes the home network host', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 404 },
      { status: 207, file: 'icloud-principal.xml' },
    ]);
    await createCaldavApi({ fetch }).discover(NEXTCLOUD);
    expect(calls[1]?.url).toBe('https://nas.local/.well-known/caldav');
    expect(calls[1]?.options.allowPrivateHost).toBe('nas.local');
  });

  it('reports 401 as auth and a DOCTYPE as bad-response', async () => {
    const denied = fakeFetch([{ status: 401 }]);
    expect(await createCaldavApi({ fetch: denied.fetch }).discover(ICLOUD)).toEqual({
      ok: false,
      reason: 'auth',
    });
    const evil = fakeFetch([{ status: 207, file: 'doctype.xml' }]);
    expect(await createCaldavApi({ fetch: evil.fetch }).discover(ICLOUD)).toEqual({
      ok: false,
      reason: 'bad-response',
    });
  });

  it('reports a blocked address as private', async () => {
    const fetch: DavFetch = () => Promise.resolve({ ok: false, reason: 'blocked-address' });
    expect(await createCaldavApi({ fetch }).discover(ICLOUD)).toEqual({
      ok: false,
      reason: 'private',
    });
  });
});

describe('CalDAV calendar and events', () => {
  it('creates „Smutje“ with MKCALENDAR and takes the next path when one is taken', async () => {
    const { fetch, calls } = fakeFetch([{ status: 405 }, { status: 201 }]);
    const made = await createCaldavApi({ fetch }).createCalendar(
      NEXTCLOUD,
      'https://nas.local/remote.php/dav/calendars/haushalt/',
      'Smutje',
    );
    expect(made).toEqual({
      ok: true,
      value: {
        href: 'https://nas.local/remote.php/dav/calendars/haushalt/smutje-2/',
        name: 'Smutje',
      },
    });
    expect(calls[0]?.options.method).toBe('MKCALENDAR');
    expect(calls[0]?.options.body).toContain('<c:comp name="VEVENT"/>');
  });

  it('lists with sync-collection: a deleted entry (404), an unchanged one skipped, a changed one read', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 207, file: 'nextcloud-sync.xml' },
      { status: 207, file: 'nextcloud-multiget.xml' },
    ]);
    const known = new Map([[`${CAL}meal-1.ics`, '"etag-alt"']]);
    const listed = await createCaldavApi({ fetch }).listChanges(
      NEXTCLOUD,
      CAL,
      { syncToken: 'http://sabre.io/ns/sync/41', known, ...window },
      TZ,
    );
    expect(listed).toEqual({
      ok: true,
      value: {
        events: [
          {
            remoteId: `${CAL}meal-2.ics`,
            etag: '"etag-neu"',
            key: 'meal-2',
            start: { date: '2026-12-05', time: '18:00' },
            minutes: 60,
            summary: 'Abendessen: Linsen & Reis',
            deleted: false,
          },
          {
            remoteId: `${CAL}meal-3.ics`,
            etag: '',
            start: { date: '1970-01-01' },
            summary: '',
            deleted: true,
          },
        ],
        full: false,
        present: [],
        syncToken: 'http://sabre.io/ns/sync/42',
      },
    });
    expect(calls[0]?.options.body).toContain(
      '<d:sync-token>http://sabre.io/ns/sync/41</d:sync-token>',
    );
    // Only the changed one is read.
    expect(calls[1]?.options.body).toContain('meal-2.ics');
    expect(calls[1]?.options.body).not.toContain('meal-1.ics');
  });

  it.each([403, 501])('falls back to calendar-query over the window on %i', async (status) => {
    const { fetch, calls } = fakeFetch([
      { status },
      { status: 207, file: 'nextcloud-sync.xml' },
      { status: 207, file: 'nextcloud-multiget.xml' },
    ]);
    const listed = await createCaldavApi({ fetch }).listChanges(
      NEXTCLOUD,
      CAL,
      { syncToken: null, known: new Map(), ...window },
      TZ,
    );
    expect(calls[1]?.options.body).toContain(
      '<c:time-range start="20261104T000000Z" end="20271203T000000Z"/>',
    );
    expect(listed.ok && listed.value.full).toBe(true);
    expect(listed.ok ? listed.value.syncToken : 'x').toBeUndefined();
    expect(listed.ok ? listed.value.present.length : -1).toBe(2);
  });

  it('starts anew without a token when the server reports valid-sync-token', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 403, file: 'valid-sync-token.xml' },
      { status: 207, file: 'nextcloud-sync.xml' },
      { status: 207, file: 'nextcloud-multiget.xml' },
    ]);
    const listed = await createCaldavApi({ fetch }).listChanges(
      NEXTCLOUD,
      CAL,
      { syncToken: 'alt', known: new Map(), ...window },
      TZ,
    );
    expect(calls[1]?.options.body).toContain('<d:sync-token></d:sync-token>');
    expect(listed.ok && listed.value.full).toBe(true);
  });

  it('writes one file per event with If-None-Match or If-Match; 412 is a precondition', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 201, etag: '"neu"' },
      { status: 412 },
      { status: 204 },
      { status: 404 },
    ]);
    const api = createCaldavApi({ fetch });
    const opts = { timeZone: TZ, stamp: '2026-12-02T10:00:00.000Z' };
    const url = caldavEventUrl(CAL, meal.key);
    expect(url).toBe(`${CAL}meal-e1.ics`);
    expect(await api.putEvent(NEXTCLOUD, url, meal, null, opts)).toEqual({
      ok: true,
      value: { etag: '"neu"' },
    });
    expect(await api.putEvent(NEXTCLOUD, url, meal, '"neu"', opts)).toEqual({
      ok: false,
      reason: 'precondition',
    });
    expect(await api.deleteEvent(NEXTCLOUD, url, '"neu"')).toEqual({ ok: true, value: null });
    expect(await api.deleteEvent(NEXTCLOUD, url, '"neu"')).toEqual({ ok: true, value: null });
    expect(calls[0]?.options.headers?.['If-None-Match']).toBe('*');
    expect(calls[1]?.options.headers?.['If-Match']).toBe('"neu"');
    expect(calls[2]?.options.headers?.['If-Match']).toBe('"neu"');
    const body = calls[0]?.options.body ?? '';
    expect(body).toContain('UID:meal-e1@smutje');
    expect(body).toContain('X-SMUTJE-KIND:meal');
    expect(body).not.toContain('METHOD:');
  });

  it('reads back what it writes', () => {
    const text = calendarObject(meal, { timeZone: TZ, stamp: '2026-12-02T10:00:00.000Z' });
    const multistatus = `<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>/x.ics</d:href><d:propstat><d:prop><c:calendar-data>${text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</c:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`;
    const read = readMultistatus(multistatus);
    expect(read?.responses[0]?.props.has('calendar-data')).toBe(true);
  });
});

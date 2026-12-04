// Tests the Google adapter with an invented fetch and the invented answers in fixtures/; never calls Google (T6, ADR-040).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { IcsEvent } from '../../domain/calendar/ical-write.ts';
import type { SafeFetchOptions, SafeFetchResult } from '../fetch/safe-fetch.ts';
import { createGoogleApi } from './client.ts';
import { googleEventOf } from './calendar.ts';
import type { GoogleFetch } from './http.ts';
import { authUrl } from './oauth.ts';

const CLIENT = { clientId: 'erfunden-client.apps.example', clientSecret: 'erfunden-geheimnis-123' };
const TZ = 'Europe/Berlin';
const NOW = Date.parse('2026-12-02T10:00:00Z');

const fixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

interface Call {
  url: string;
  options: SafeFetchOptions;
}
function fakeFetch(answers: readonly { status: number; file?: string }[]): {
  fetch: GoogleFetch;
  calls: Call[];
} {
  const calls: Call[] = [];
  const fetch: GoogleFetch = (url, options) => {
    calls.push({ url, options });
    const next = answers[calls.length - 1];
    if (next === undefined) return Promise.resolve({ ok: false, reason: 'network' });
    const result: SafeFetchResult = {
      ok: true,
      status: next.status,
      url,
      contentType: 'application/json',
      body: next.file === undefined ? new Uint8Array() : fixture(next.file),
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
  alarmMinutes: 40,
};

describe('Google OAuth', () => {
  it('builds the address with PKCE, offline access and only the narrow right', () => {
    const url = new URL(
      authUrl({
        clientId: CLIENT.clientId,
        redirectUri: 'https://smutje.example/api/connections/google/callback',
        state: 'st',
        codeChallenge: 'ch',
      }),
    );
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      scope: 'https://www.googleapis.com/auth/calendar.app.created',
      access_type: 'offline',
      prompt: 'consent',
      code_challenge_method: 'S256',
      code_challenge: 'ch',
      state: 'st',
    });
  });

  it('exchanges the code as a form with verifier and secret', async () => {
    const { fetch, calls } = fakeFetch([{ status: 200, file: 'token-ok.json' }]);
    const api = createGoogleApi({ fetch, nowMs: () => NOW });
    const result = await api.exchangeCode(CLIENT, {
      code: 'c',
      codeVerifier: 'v',
      redirectUri: 'https://x.example/cb',
    });
    expect(result).toEqual({
      ok: true,
      value: {
        accessToken: 'ya29.erfunden-zugang-0123456789',
        expiresAt: '2026-12-02T10:59:59.000Z',
        refreshToken: '1//erfunden-erneuern-0123456789',
        scopes: ['https://www.googleapis.com/auth/calendar.app.created'],
      },
    });
    expect(calls[0]?.url).toBe('https://oauth2.googleapis.com/token');
    expect(calls[0]?.options.headers?.['Content-Type']).toBe('application/x-www-form-urlencoded');
    const form = new URLSearchParams(calls[0]?.options.body);
    expect(form.get('code_verifier')).toBe('v');
    expect(form.get('grant_type')).toBe('authorization_code');
    expect(calls[0]?.options.maxRedirects).toBe(0);
    expect(calls[0]?.options.allowHttp).toBe(false);
  });

  it('invalid_grant on refresh means reauth', async () => {
    const { fetch } = fakeFetch([{ status: 400, file: 'token-invalid-grant.json' }]);
    const api = createGoogleApi({ fetch, nowMs: () => NOW });
    expect(await api.refresh(CLIENT, 'r')).toEqual({ ok: false, reason: 'reauth' });
  });

  it('revokes with a form; a failure is only false', async () => {
    const ok = fakeFetch([{ status: 200 }]);
    expect(await createGoogleApi({ fetch: ok.fetch }).revoke('t')).toBe(true);
    expect(ok.calls[0]?.url).toBe('https://oauth2.googleapis.com/revoke');
    expect(await createGoogleApi({ fetch: fakeFetch([]).fetch }).revoke('t')).toBe(false);
  });
});

describe('Google Calendar', () => {
  it('creates the calendar „Smutje“', async () => {
    const { fetch, calls } = fakeFetch([{ status: 200, file: 'calendar-created.json' }]);
    const result = await createGoogleApi({ fetch }).createCalendar('tok', {
      summary: 'Smutje',
      timeZone: TZ,
    });
    expect(result).toEqual({ ok: true, value: { id: 'erfunden123@group.calendar.google.com' } });
    expect(calls[0]?.options.headers?.['Authorization']).toBe('Bearer tok');
    expect(JSON.parse(calls[0]?.options.body ?? '')).toEqual({ summary: 'Smutje', timeZone: TZ });
  });

  it('reads all pages, own key, foreign event and a deletion', async () => {
    const { fetch, calls } = fakeFetch([
      { status: 200, file: 'events-page-1.json' },
      { status: 200, file: 'events-page-2.json' },
    ]);
    const result = await createGoogleApi({ fetch }).listEvents(
      'tok',
      'cal@x',
      { timeMin: '2026-11-04T00:00:00Z', timeMax: '2027-12-03T00:00:00Z' },
      TZ,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        nextSyncToken: 'sync-erfunden-1',
        events: [
          {
            remoteId: 'ev-mahl',
            etag: '"3381"',
            key: 'meal-e1',
            start: { date: '2026-12-10', time: '18:00' },
            minutes: 45,
            summary: 'Abendessen: Linsensuppe',
            deleted: false,
          },
          {
            remoteId: 'ev-fremd',
            etag: '"3382"',
            start: { date: '2026-12-20' },
            summary: 'Grillen im Hof',
            deleted: false,
          },
          {
            remoteId: 'ev-weg',
            etag: '',
            start: { date: '1970-01-01' },
            summary: '',
            deleted: true,
          },
        ],
      },
    });
    const second = new URL(calls[1]?.url ?? '');
    expect(second.pathname).toBe('/calendar/v3/calendars/cal%40x/events');
    expect(second.searchParams.get('pageToken')).toBe('seite-2');
    expect(second.searchParams.get('showDeleted')).toBe('true');
  });

  it('410 on a sync token is `gone`, so the run starts anew', async () => {
    const { fetch, calls } = fakeFetch([{ status: 410, file: 'sync-token-gone.json' }]);
    const result = await createGoogleApi({ fetch }).listEvents(
      'tok',
      'c',
      { syncToken: 'alt' },
      TZ,
    );
    expect(result).toEqual({ ok: false, reason: 'gone' });
    const url = new URL(calls[0]?.url ?? '');
    expect(url.searchParams.get('syncToken')).toBe('alt');
    expect(url.searchParams.get('timeMin')).toBeNull();
  });

  it('writes an event with the key in extendedProperties and the cook alarm', async () => {
    expect(googleEventOf(meal, TZ)).toEqual({
      summary: 'Abendessen: Linsensuppe',
      description: 'Aus Smutje',
      start: { dateTime: '2026-12-10T17:00:00.000Z', timeZone: TZ },
      end: { dateTime: '2026-12-10T17:45:00.000Z', timeZone: TZ },
      extendedProperties: { private: { smutjeKey: 'meal-e1' } },
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 40 }] },
    });
    const allDay = googleEventOf(
      {
        key: 'occasion-o1-2026-12-24',
        kind: 'occasion',
        id: 'o1',
        date: '2026-12-24',
        summary: 'Heiligabend',
      },
      TZ,
    );
    expect([allDay['start'], allDay['end']]).toEqual([
      { date: '2026-12-24' },
      { date: '2026-12-25' },
    ]);
    const { fetch, calls } = fakeFetch([{ status: 200, file: 'event-inserted.json' }]);
    expect(await createGoogleApi({ fetch }).insertEvent('tok', 'c', meal, TZ)).toEqual({
      ok: true,
      value: { remoteId: 'ev-neu', etag: '"4001"' },
    });
    expect(calls[0]?.options.method).toBe('POST');
  });

  it('a delete of a gone event counts as done; 401 is unauthorized; 429 is quota', async () => {
    const { fetch } = fakeFetch([{ status: 410 }, { status: 401 }, { status: 429 }]);
    const api = createGoogleApi({ fetch });
    expect(await api.deleteEvent('t', 'c', 'x')).toEqual({ ok: true, value: null });
    expect(await api.patchEvent('t', 'c', 'x', meal, TZ)).toEqual({
      ok: false,
      reason: 'unauthorized',
    });
    expect(await api.deleteEvent('t', 'c', 'x')).toEqual({ ok: false, reason: 'quota' });
  });

  it('never calls a host other than Google', async () => {
    const { fetch, calls } = fakeFetch([{ status: 200 }]);
    const result = await createGoogleApi({ fetch }).createCalendar('t', {
      summary: 'S',
      timeZone: TZ,
    });
    expect(result.ok).toBe(false);
    expect(calls.every((c) => new URL(c.url).hostname.endsWith('googleapis.com'))).toBe(true);
  });
});

// Tests the texts and choices of the .ics import and of the page „Anbindungen“ (T5, T6, T7).
import { describe, expect, it } from 'vitest';
import {
  caldavErrorText,
  caldavState,
  defaultPicks,
  feedState,
  googleResultText,
  googleState,
  importErrorText,
} from './connections.ts';
import { de } from './i18n/de.ts';

describe('defaultPicks', () => {
  it('picks every event that is not there yet', () => {
    const event = { title: 'X', date: '2026-12-01', repeat: 'once' as const, typeId: 'eigener' };
    const picks = defaultPicks({
      events: [
        { ...event, index: 0, duplicate: false },
        { ...event, index: 1, duplicate: true },
        { ...event, index: 2, duplicate: false },
      ],
      skipped: [],
      simplified: 0,
    });
    expect([...picks]).toEqual([0, 2]);
  });
});

describe('importErrorText', () => {
  it('names the error of the file', () => {
    expect(importErrorText('not-ical')).toBe(de.occasion.importError.notIcal);
    expect(importErrorText('too-many')).toBe(de.occasion.importError.tooMany);
    expect(importErrorText('too-large')).toBe(de.occasion.importError.tooLarge);
    expect(importErrorText('network')).toBe(de.errors.network);
  });
});

describe('feedState', () => {
  const url = 'https://kalender.example.invalid/a.ics';
  it('shows nothing before the first read', () => {
    expect(feedState({ url, count: 0 })).toBeUndefined();
  });
  it('shows an error before the time', () => {
    expect(
      feedState({ url, count: 3, lastFetchAt: '2026-12-02T05:00:00.000Z', lastError: 'fetch' }),
    ).toEqual({ text: de.connections.error.fetch, error: true });
  });
  it('shows when it was read and how many events', () => {
    const state = feedState({ url, count: 3, lastFetchAt: '2026-12-02T05:00:00.000Z' });
    expect(state?.error).toBe(false);
    expect(state?.text).toMatch(/^Zuletzt gelesen: .*2026.*, 3 Termine$/);
  });
});

describe('googleState and googleResultText (T6)', () => {
  const view = {
    configured: true,
    connected: true,
    enabled: true,
    options: { categories: ['meals' as const], details: 'title' as const, cookAlarm: false },
    tasks: { enabled: false, granted: false },
    pending: 0,
  };
  it('shows the error, else when it ran, else nothing', () => {
    expect(googleState(view)).toBeUndefined();
    expect(googleState({ ...view, lastError: 'reauth' })).toEqual({
      text: de.connections.error.reauth,
      error: true,
    });
    expect(googleState({ ...view, lastSyncAt: '2026-12-02T05:00:00.000Z' })?.text).toMatch(
      /^Zuletzt abgeglichen: .*2026/,
    );
  });
  it('reads the way back from Google', () => {
    expect(googleResultText('?google=ok')).toEqual({
      text: de.connections.google.result.ok,
      ok: true,
    });
    expect(googleResultText('?google=error')?.ok).toBe(false);
    expect(googleResultText('')).toBeUndefined();
  });
});

describe('caldavState and caldavErrorText (T7)', () => {
  const view = {
    configured: true,
    connected: true,
    enabled: true,
    allowPrivateHost: false,
    options: { categories: ['meals' as const], details: 'title' as const, cookAlarm: false },
    pending: 0,
  };
  it('shows the error of the last run, never a Google text', () => {
    expect(caldavState(view)).toBeUndefined();
    expect(caldavState({ ...view, lastError: 'auth' })?.text).toBe(de.connections.error.auth);
    expect(caldavState({ ...view, lastError: 'network' })?.text).toBe(
      de.connections.caldav.error.network,
    );
    expect(caldavState({ ...view, lastSyncAt: '2026-12-02T05:00:00.000Z' })?.error).toBe(false);
  });
  it('names a failed connect', () => {
    expect(caldavErrorText('private')).toBe(de.connections.error.private);
    expect(caldavErrorText('bad-url')).toBe(de.connections.caldav.error.badUrl);
    expect(caldavErrorText('unknown')).toBe(de.connections.caldav.error.network);
  });
});

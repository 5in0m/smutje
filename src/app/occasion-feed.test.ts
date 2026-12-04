// Tests the subscribed calendar with an invented fetcher (no network): set, webcal, http refused, refresh replaces events, errors keep the old ones, snapshot and calendar without the address (T5).
import { beforeEach, describe, expect, it } from 'vitest';
import type { CalendarFetcher, DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { calendarEvents } from './calendar.ts';
import type { CommandContext } from './context.ts';
import { feedView, getFeed, listFeedEvents, refreshFeed, setFeed } from './occasion-feed.ts';
import { planSnapshot } from './snapshot.ts';
import { NOT_UNDOABLE, undoTx } from './undo.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const URL_SECRET = 'https://kalender.example.invalid/geheim/basic.ics';
const calendar = (...events: string[]): string =>
  `BEGIN:VCALENDAR\r\n${events.join('')}END:VCALENDAR\r\n`;
const event = (summary: string, start: string, extra = ''): string =>
  `BEGIN:VEVENT\r\nUID:${summary}@example.invalid\r\nSUMMARY:${summary}\r\nDTSTART;VALUE=DATE:${start}\r\n${extra}END:VEVENT\r\n`;
const at = { now: '2026-12-02T05:00:00.000Z', today: '2026-12-02' };

let store: DocumentStore;
let ctx: CommandContext;
let answer: Awaited<ReturnType<CalendarFetcher['fetchCalendar']>>;
const asked: string[] = [];
const fetcher: CalendarFetcher = {
  fetchCalendar: (url) => {
    asked.push(url);
    return Promise.resolve(answer);
  },
};

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  ctx = { by: ID(900), now: '2026-12-02T10:00:00.000Z', newId: () => ID(1) };
  asked.length = 0;
});

describe('setFeed', () => {
  it('turns webcal into https, refuses http and removes with null', () => {
    const set = setFeed(store, ctx, 'webcal://kalender.example.invalid/geheim/basic.ics');
    expect(set).toMatchObject({ ok: true, value: { feed: { url: URL_SECRET, count: 0 } } });
    expect(setFeed(store, ctx, 'http://kalender.example.invalid/a.ics')).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'url', code: 'url' }],
    });
    expect(getFeed(store)?.feed.setBy).toBe(ID(900));
    expect(setFeed(store, ctx, null)).toMatchObject({ ok: true, value: { feed: null } });
    expect(feedView(store)).toBeNull();
  });

  it('is not undoable', () => {
    expect(NOT_UNDOABLE).toEqual(expect.arrayContaining(['feed.set', 'feed.refresh']));
    const set = setFeed(store, ctx, URL_SECRET);
    if (!set.ok) throw new Error('set');
    expect(undoTx(store, ctx, set.value.tx)).toEqual({ ok: false, reason: 'not-found' });
  });
});

describe('refreshFeed', () => {
  it('needs a calendar', async () => {
    expect(await refreshFeed(store, fetcher, at)).toEqual({ ok: false, reason: 'not-found' });
  });

  it('replaces the events, keeps repeating ones and drops old single ones', async () => {
    setFeed(store, ctx, URL_SECRET);
    answer = {
      ok: true,
      text: calendar(
        event('Geburtstag Erika', '19800315', 'RRULE:FREQ=YEARLY\r\n'),
        event('Zahnarzt', '20261210'),
        event('Lange her', '20250101'),
      ),
    };
    const first = await refreshFeed(store, fetcher, at);
    expect(first).toEqual({ ok: true, value: { url: URL_SECRET, lastFetchAt: at.now, count: 2 } });
    expect(asked).toEqual([URL_SECRET]);
    answer = { ok: true, text: calendar(event('Neu', '20261220')) };
    await refreshFeed(store, fetcher, at);
    expect(listFeedEvents(store).map((e) => e.title)).toEqual(['Neu']);
    expect(store.get('occasion-feed', 'feed')?.updatedBy).toBe(ID(900));
  });

  it('keeps the old events on an error and sets lastError', async () => {
    setFeed(store, ctx, URL_SECRET);
    answer = { ok: true, text: calendar(event('Zahnarzt', '20261210')) };
    await refreshFeed(store, fetcher, at);
    answer = { ok: false, reason: 'fetch' };
    const failed = await refreshFeed(store, fetcher, at);
    expect(failed).toMatchObject({ ok: true, value: { lastError: 'fetch', count: 1 } });
    answer = { ok: true, text: 'kein Kalender' };
    expect(await refreshFeed(store, fetcher, at)).toMatchObject({
      ok: true,
      value: { lastError: 'not-ical', count: 1 },
    });
    answer = { ok: true, text: calendar(event('Zahnarzt', '20261210')) };
    const fine = await refreshFeed(store, fetcher, at);
    expect(fine.ok && fine.value.lastError).toBe(undefined);
  });

  it('shows the events in snapshot and calendar, never the address', async () => {
    setFeed(store, ctx, URL_SECRET);
    answer = {
      ok: true,
      text: calendar(event('Geburtstag Erika', '19800315', 'RRULE:FREQ=YEARLY\r\n')),
    };
    await refreshFeed(store, fetcher, at);
    const snapshot = planSnapshot(store, at.today);
    expect(snapshot.feedEvents.map((e) => e.title)).toEqual(['Geburtstag Erika']);
    expect(JSON.stringify(snapshot)).not.toContain('geheim');
    const events = calendarEvents(store, {
      from: '2027-03-01',
      to: '2027-03-31',
      options: { categories: ['occasions'], details: 'title', cookAlarm: false },
    });
    // Outside a birthday is only „Geburtstag“, without the name (ADR-024).
    expect(events.map((e) => e.summary)).toContain('Geburtstag');
    expect(JSON.stringify(events)).not.toContain('Erika');
  });
});

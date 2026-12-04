// Use cases of the subscribed calendar for special days: show, set or remove (admin), read again by the scheduler or a tap; errors keep the old events (T5, P13, ADR-007, ADR-024, ADR-030).
import {
  FEED_ID,
  feedUrl,
  keptFeedEvents,
  occasionFeedSchema,
  type FeedError,
  type OccasionFeed,
} from '../domain/calendar/feed.ts';
import { parseIcs, type ParsedEvent } from '../domain/calendar/ical-read.ts';
import type { CalendarFetcher, DocumentStore } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getSettings } from './settings.ts';

export interface FeedView {
  url: string;
  lastFetchAt?: string;
  lastError?: FeedError;
  count: number;
}

export function getFeed(store: DocumentStore): { feed: OccasionFeed; version: number } | undefined {
  const doc = store.get('occasion-feed', FEED_ID);
  if (doc === undefined) return undefined;
  const parsed = occasionFeedSchema.safeParse(doc.data);
  return parsed.success ? { feed: parsed.data, version: doc.version } : undefined;
}

/** What the page „Anbindungen“ shows; null without a calendar. */
export function feedView(store: DocumentStore): FeedView | null {
  const feed = getFeed(store)?.feed;
  if (feed === undefined) return null;
  return {
    url: feed.url,
    ...(feed.lastFetchAt === undefined ? {} : { lastFetchAt: feed.lastFetchAt }),
    ...(feed.lastError === undefined ? {} : { lastError: feed.lastError }),
    count: feed.events.length,
  };
}

/** The events for the calendar and the device, without the address. */
export function listFeedEvents(store: DocumentStore): ParsedEvent[] {
  return getFeed(store)?.feed.events ?? [];
}

/**
 * Command `feed.set` (admin, not undoable): a new address starts without events, `null` removes
 * the calendar; `webcal://` becomes `https://`, anything but https is `invalid` (finding `url`).
 */
export function setFeed(
  store: DocumentStore,
  ctx: CommandContext,
  input: string | null,
): CommandResult<{ feed: FeedView | null; tx: number }> {
  const current = store.get('occasion-feed', FEED_ID);
  const meta = { command: 'feed.set', by: ctx.by, at: ctx.now };
  if (input === null) {
    if (current === undefined) return { ok: true, value: { feed: null, tx: store.lastSeq() } };
    const result = store.write(meta, [
      { type: 'delete', kind: 'occasion-feed', id: FEED_ID, expectedVersion: current.version },
    ]);
    if (!result.ok) return conflictOf(result);
    return { ok: true, value: { feed: null, tx: result.tx } };
  }
  const url = feedUrl(input);
  if (url === undefined) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'url', code: 'url' }],
    };
  }
  const old = getFeed(store)?.feed;
  const feed: OccasionFeed =
    old !== undefined && old.url === url
      ? { ...old, setBy: ctx.by }
      : { id: FEED_ID, url, setBy: ctx.by, events: [] };
  const result = store.write(meta, [
    {
      type: 'put',
      kind: 'occasion-feed',
      id: FEED_ID,
      expectedVersion: current?.version ?? null,
      data: feed,
    },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { feed: feedView(store), tx: result.tx } };
}

/**
 * Command `feed.refresh` (scheduler and tap, not undoable): fetches the calendar and replaces its
 * events; an error sets `lastError` and keeps the old ones. Written as the account that set it.
 */
export async function refreshFeed(
  store: DocumentStore,
  fetcher: CalendarFetcher,
  at: { now: string; today: string },
): Promise<CommandResult<FeedView>> {
  const before = getFeed(store);
  if (before === undefined) return { ok: false, reason: 'not-found' };
  const fetched = await fetcher.fetchCalendar(before.feed.url);
  const rest: OccasionFeed = { ...before.feed };
  delete rest.lastError;
  let next: OccasionFeed;
  if (!fetched.ok) next = { ...rest, lastFetchAt: at.now, lastError: fetched.reason };
  else {
    const parsed = parseIcs(fetched.text, { timeZone: getSettings(store).timeZone });
    next =
      'error' in parsed
        ? { ...rest, lastFetchAt: at.now, lastError: parsed.error }
        : { ...rest, lastFetchAt: at.now, events: keptFeedEvents(parsed.events, at.today) };
  }
  const result = store.write({ command: 'feed.refresh', by: before.feed.setBy, at: at.now }, [
    {
      type: 'put',
      kind: 'occasion-feed',
      id: FEED_ID,
      expectedVersion: before.version,
      data: next,
    },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: feedView(store) ?? { url: next.url, count: next.events.length } };
}

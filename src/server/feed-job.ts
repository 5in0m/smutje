// The scheduler job that reads the subscribed calendar once a day, 5 minutes after the start, with today's date in the household's time zone (T5, P13, ADR-024).
import { refreshFeed } from '../app/occasion-feed.ts';
import { getSettings } from '../app/settings.ts';
import type { CalendarFetcher, DocumentStore } from '../domain/ports.ts';
import { todayIn } from './data.ts';
import { FEED_JOB } from './routes/connections.ts';
import type { Job } from './scheduler.ts';

const MINUTE_MS = 60_000;
export const FEED_INTERVAL_MS = 24 * 60 * MINUTE_MS;
export const FEED_FIRST_DELAY_MS = 5 * MINUTE_MS;

export function feedJob(options: {
  documents: DocumentStore;
  calendars: CalendarFetcher;
  now?: () => string;
  today?: () => string;
}): Job {
  const { documents } = options;
  return {
    name: FEED_JOB,
    intervalMs: FEED_INTERVAL_MS,
    firstDelayMs: FEED_FIRST_DELAY_MS,
    run: async () => {
      const now = options.now?.() ?? new Date().toISOString();
      const today = options.today?.() ?? todayIn(getSettings(documents).timeZone);
      // Without a calendar there is nothing to do (`not-found`); a fetch error is stored, not thrown.
      await refreshFeed(documents, options.calendars, { now, today });
    },
  };
}

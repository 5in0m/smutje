// The scheduler job of the CalDAV sync: at most once an hour, first run 12 minutes after the start, today in the household's time zone; only with a calendar and the switch on (T7, P13, ADR-040, ADR-041).
import { randomUUID } from 'node:crypto';
import { syncCaldav } from '../app/caldav-sync.ts';
import { getSettings } from '../app/settings.ts';
import { SYNC_INTERVAL_MS } from '../domain/calendar/sync.ts';
import type { CaldavApi, DocumentStore } from '../domain/ports.ts';
import { todayIn } from './data.ts';
import { CALDAV_JOB } from './routes/caldav.ts';
import type { Job } from './scheduler.ts';

export const CALDAV_FIRST_DELAY_MS = 12 * 60_000;

export function caldavJob(options: {
  documents: DocumentStore;
  caldav: CaldavApi;
  now?: () => string;
  today?: () => string;
}): Job {
  const { documents } = options;
  return {
    name: CALDAV_JOB,
    intervalMs: SYNC_INTERVAL_MS,
    firstDelayMs: CALDAV_FIRST_DELAY_MS,
    run: async () => {
      // Errors of the server are stored at the connection (`lastError`), not thrown.
      await syncCaldav({
        store: documents,
        api: options.caldav,
        now: options.now?.() ?? new Date().toISOString(),
        today: options.today?.() ?? todayIn(getSettings(documents).timeZone),
        newId: randomUUID,
      });
    },
  };
}

// The scheduler job of the Google sync: at most once an hour, first run 10 minutes after the start, today in the household's time zone; only with access and the switch on (T6, P13, ADR-040).
import { randomUUID } from 'node:crypto';
import { syncGoogle } from '../app/calendar-sync.ts';
import { getSettings } from '../app/settings.ts';
import { SYNC_INTERVAL_MS } from '../domain/calendar/sync.ts';
import type { DocumentStore, GoogleApi } from '../domain/ports.ts';
import { todayIn } from './data.ts';
import { GOOGLE_JOB } from './routes/google.ts';
import type { Job } from './scheduler.ts';

export const GOOGLE_FIRST_DELAY_MS = 10 * 60_000;

export function googleJob(options: {
  documents: DocumentStore;
  google: GoogleApi;
  now?: () => string;
  today?: () => string;
}): Job {
  const { documents } = options;
  return {
    name: GOOGLE_JOB,
    intervalMs: SYNC_INTERVAL_MS,
    firstDelayMs: GOOGLE_FIRST_DELAY_MS,
    run: async () => {
      // Errors of Google are stored at the connection (`lastError`), not thrown.
      await syncGoogle({
        store: documents,
        api: options.google,
        now: options.now?.() ?? new Date().toISOString(),
        today: options.today?.() ?? todayIn(getSettings(documents).timeZone),
        newId: randomUUID,
      });
    },
  };
}

// The scheduler job of the Google Tasks sync: at most once an hour, first run 14 minutes after the start (after the calendar's 10); only with access, the right for Tasks and the switch on (T9, P13, ADR-025, ADR-040).
import { randomUUID } from 'node:crypto';
import { syncGoogleTasks } from '../app/tasks-sync.ts';
import { getSettings } from '../app/settings.ts';
import { SYNC_INTERVAL_MS } from '../domain/calendar/sync.ts';
import type { DocumentStore, GoogleApi } from '../domain/ports.ts';
import { todayIn } from './data.ts';
import { GOOGLE_TASKS_JOB } from './routes/google.ts';
import type { Job } from './scheduler.ts';

export const GOOGLE_TASKS_FIRST_DELAY_MS = 14 * 60_000;

export function googleTasksJob(options: {
  documents: DocumentStore;
  google: GoogleApi;
  now?: () => string;
  today?: () => string;
}): Job {
  const { documents } = options;
  return {
    name: GOOGLE_TASKS_JOB,
    intervalMs: SYNC_INTERVAL_MS,
    firstDelayMs: GOOGLE_TASKS_FIRST_DELAY_MS,
    run: async () => {
      // Errors of Google stay out of the log; only `reauth` is stored at the connection.
      await syncGoogleTasks({
        store: documents,
        api: options.google,
        now: options.now?.() ?? new Date().toISOString(),
        today: options.today?.() ?? todayIn(getSettings(documents).timeZone),
        newId: randomUUID,
      });
    },
  };
}

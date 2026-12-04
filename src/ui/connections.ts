// Texts and choices of the .ics import and of the page „Anbindungen“: preselected picks, error texts, state of the subscribed calendar, of Google and of CalDAV (T5, T6, T7, ADR-024, ADR-040, ADR-041).
import type {
  CaldavViewResponse,
  FeedViewResponse,
  GoogleViewResponse,
  IcsPreviewResponse,
} from '../domain/contract/connections.ts';
import { de, fill } from './i18n/de.ts';

const whenFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

/** Preselected are all events that are not there yet. */
export function defaultPicks(preview: IcsPreviewResponse): Set<number> {
  return new Set(preview.events.filter((e) => !e.duplicate).map((e) => e.index));
}

/** The text for an error of the import; anything unknown is the network text. */
export function importErrorText(error: string): string {
  if (error === 'not-ical') return de.occasion.importError.notIcal;
  if (error === 'too-many') return de.occasion.importError.tooMany;
  if (error === 'too-large') return de.occasion.importError.tooLarge;
  return de.errors.network;
}

/** The error of the last read, else when it was read and how many events it had; empty before the first read. */
export function feedState(feed: FeedViewResponse): { text: string; error: boolean } | undefined {
  if (feed.lastError !== undefined) {
    const texts = {
      fetch: de.connections.error.fetch,
      'too-large': de.connections.error.tooLarge,
      'not-ical': de.connections.error.notIcal,
      'too-many': de.connections.error.tooMany,
    } as const;
    return { text: texts[feed.lastError], error: true };
  }
  if (feed.lastFetchAt === undefined) return undefined;
  const when = whenFormat.format(new Date(feed.lastFetchAt));
  return { text: fill(de.connections.lastFetch, { when, n: feed.count }), error: false };
}

/** The error of the last Google run, else when it ran; empty before the first run (T6). */
export function googleState(
  view: GoogleViewResponse,
): { text: string; error: boolean } | undefined {
  if (view.lastError !== undefined) {
    const texts = {
      reauth: de.connections.error.reauth,
      network: de.connections.error.network,
      quota: de.connections.error.quota,
      'calendar-gone': de.connections.error.calendarGone,
      'too-many-changes': de.connections.error.tooManyChanges,
    } as const;
    return { text: texts[view.lastError], error: true };
  }
  if (view.lastSyncAt === undefined) return undefined;
  const when = whenFormat.format(new Date(view.lastSyncAt));
  return { text: fill(de.connections.lastSync, { when }), error: false };
}

/** The message after Google sent the browser back (`?google=ok|error`); undefined otherwise. */
export function googleResultText(search: string): { text: string; ok: boolean } | undefined {
  const outcome = new URLSearchParams(search).get('google');
  if (outcome === 'ok') return { text: de.connections.google.result.ok, ok: true };
  if (outcome === 'error') return { text: de.connections.google.result.error, ok: false };
  return undefined;
}

/** The error of the last CalDAV run, else when it ran; empty before the first run (T7). */
export function caldavState(
  view: CaldavViewResponse,
): { text: string; error: boolean } | undefined {
  if (view.lastError !== undefined) {
    const texts = {
      auth: de.connections.error.auth,
      network: de.connections.caldav.error.network,
      'calendar-gone': de.connections.caldav.error.calendarGone,
      'bad-response': de.connections.error.badResponse,
      'too-many-changes': de.connections.error.tooManyChanges,
    } as const;
    return { text: texts[view.lastError], error: true };
  }
  if (view.lastSyncAt === undefined) return undefined;
  const when = whenFormat.format(new Date(view.lastSyncAt));
  return { text: fill(de.connections.lastSync, { when }), error: false };
}

/** The text for a failed connect or calendar choice; anything unknown is the network text (T7). */
export function caldavErrorText(error: string | undefined): string {
  if (error === 'auth') return de.connections.error.auth;
  if (error === 'private') return de.connections.error.private;
  if (error === 'bad-response') return de.connections.error.badResponse;
  if (error === 'bad-url') return de.connections.caldav.error.badUrl;
  return de.connections.caldav.error.network;
}

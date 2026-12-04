// A subscribed calendar for special days: stored format, which events are kept, and its events as read-only calendar items; pure (T5, P13, ADR-024).
import { z } from 'zod';
import { idSchema, localDateSchema, timeSchema, type OccasionType } from '../model/schema.ts';
import { addDays } from '../model/week.ts';
import { guessOccasionType, ICS_LIMITS, type ParsedEvent } from './ical-read.ts';
import type { CalendarItem } from './items.ts';
import { occasionDates } from './occasions.ts';

export const FEED_ID = 'feed';
export const FEED_ERRORS = ['fetch', 'too-large', 'not-ical', 'too-many'] as const;
export type FeedError = (typeof FEED_ERRORS)[number];
/** Single events are kept from 31 days before until 400 days after today; repeating ones always. */
export const FEED_KEEP = { pastDays: 31, futureDays: 400 } as const;

// Typed as the reader's event, so that reader and stored format must agree.
export const parsedEventSchema: z.ZodType<ParsedEvent> = z.strictObject({
  uid: z.string().min(1).max(500).optional(),
  smutjeKey: z.string().min(1).max(500).optional(),
  title: z.string().min(1).max(80),
  date: localDateSchema,
  endDate: localDateSchema.optional(),
  time: timeSchema.optional(),
  minutes: z.int().min(5).max(1440).optional(),
  repeat: z.enum(['once', 'yearly', 'weekly']),
});

export const occasionFeedSchema = z.strictObject({
  id: z.literal(FEED_ID),
  url: z.url().max(2000), // only https; webcal:// becomes https:// when saved
  setBy: idSchema, // account the scheduler writes with
  lastFetchAt: z.iso.datetime().optional(),
  lastError: z.enum(FEED_ERRORS).optional(),
  events: z.array(parsedEventSchema).max(ICS_LIMITS.maxEvents),
});
export type OccasionFeed = z.infer<typeof occasionFeedSchema>;

/** `webcal://` becomes `https://`; only https with a host, else undefined. */
export function feedUrl(input: string): string | undefined {
  const trimmed = input.trim();
  const text = /^webcals?:\/\//i.test(trimmed) ? trimmed.replace(/^webcals?:/i, 'https:') : trimmed;
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || url.hostname === '' || text.length > 2000) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

/** The events worth keeping on `today`: repeating ones, and single ones near today. */
export function keptFeedEvents(events: readonly ParsedEvent[], today: string): ParsedEvent[] {
  const from = addDays(today, -FEED_KEEP.pastDays);
  const to = addDays(today, FEED_KEEP.futureDays);
  return events.filter(
    (e) => e.repeat !== 'once' || ((e.endDate ?? e.date) >= from && e.date <= to),
  );
}

/** FNV-1a, 32 bit, as 8 hex digits; only for keys, not for safety. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** The key part of an event: from its UID, else from title and date. */
export const feedHash = (event: ParsedEvent): string =>
  fnv1a(event.uid ?? `${event.title}|${event.date}`);

/** The events of the subscribed calendar that touch `[from, to]`, read-only, with a guessed kind. */
export function feedItems(input: {
  from: string;
  to: string;
  events: readonly ParsedEvent[];
  types: readonly OccasionType[];
}): CalendarItem[] {
  const items: CalendarItem[] = [];
  for (const event of input.events) {
    const hash = feedHash(event);
    const length =
      event.endDate === undefined
        ? 0
        : Math.round((Date.parse(event.endDate) - Date.parse(event.date)) / 86_400_000);
    const typeId = guessOccasionType(event.title, input.types);
    for (const date of occasionDates(event, input.from, input.to)) {
      items.push({
        key: `feed-${hash}-${date}`,
        kind: 'occasion',
        id: `feed-${hash}`,
        date,
        ...(length > 0 ? { endDate: addDays(date, length) } : {}),
        ...(event.time === undefined ? {} : { time: event.time }),
        ...(event.minutes === undefined ? {} : { minutes: event.minutes }),
        allDay: event.time === undefined,
        title: event.title,
        typeId,
        readOnly: true,
      });
    }
  }
  return items;
}

/** True for an item of the subscribed calendar. */
export const isFeedItem = (item: CalendarItem): boolean => item.key.startsWith('feed-');

// Tests the subscribed calendar: address check, kept events, stable keys and read-only items in the calendar (T5).
import { describe, expect, it } from 'vitest';
import { defaultOccasionTypes } from '../model/occasion-types.ts';
import { feedItems, feedUrl, fnv1a, keptFeedEvents, occasionFeedSchema } from './feed.ts';
import type { ParsedEvent } from './ical-read.ts';
import { calendarItems } from './items.ts';

const birthday: ParsedEvent = {
  uid: 'g1',
  title: 'Geburtstag Erika',
  date: '1980-03-15',
  repeat: 'yearly',
};
const dentist: ParsedEvent = {
  title: 'Zahnarzt',
  date: '2026-12-10',
  time: '09:00',
  minutes: 30,
  repeat: 'once',
};

describe('feedUrl', () => {
  it('turns webcal into https and refuses http', () => {
    expect(feedUrl('webcal://example.org/a.ics')).toBe('https://example.org/a.ics');
    expect(feedUrl(' https://example.org/b.ics ')).toBe('https://example.org/b.ics');
    expect(feedUrl('http://example.org/a.ics')).toBeUndefined();
    expect(feedUrl('kein Link')).toBeUndefined();
  });
});

describe('keptFeedEvents', () => {
  it('keeps repeating events and single ones near today', () => {
    const old: ParsedEvent = { title: 'Alt', date: '2026-10-01', repeat: 'once' };
    const far: ParsedEvent = { title: 'Fern', date: '2028-06-01', repeat: 'once' };
    expect(keptFeedEvents([birthday, dentist, old, far], '2026-12-02')).toEqual([
      birthday,
      dentist,
    ]);
  });
});

describe('fnv1a', () => {
  it('is stable and has 8 hex digits', () => {
    expect(fnv1a('')).toBe('811c9dc5');
    expect(fnv1a('a')).toBe('e40c292c');
  });
});

describe('feedItems', () => {
  it('shows events as read-only special days with a guessed kind', () => {
    const items = feedItems({
      from: '2026-12-01',
      to: '2027-03-31',
      events: [birthday, dentist],
      types: defaultOccasionTypes,
    });
    expect(items).toEqual([
      {
        key: `feed-${fnv1a('g1')}-2027-03-15`,
        kind: 'occasion',
        id: `feed-${fnv1a('g1')}`,
        date: '2027-03-15',
        allDay: true,
        title: 'Geburtstag Erika',
        typeId: 'geburtstag',
        readOnly: true,
      },
      {
        key: `feed-${fnv1a('Zahnarzt|2026-12-10')}-2026-12-10`,
        kind: 'occasion',
        id: `feed-${fnv1a('Zahnarzt|2026-12-10')}`,
        date: '2026-12-10',
        time: '09:00',
        minutes: 30,
        allDay: false,
        title: 'Zahnarzt',
        typeId: 'eigener',
        readOnly: true,
      },
    ]);
  });

  it('comes into the calendar with the other special days', () => {
    const items = calendarItems({
      from: '2026-12-01',
      to: '2026-12-31',
      entries: [],
      trips: [],
      recipeTitles: new Map(),
      meals: [],
      types: defaultOccasionTypes,
      feedEvents: [dentist],
    });
    expect(items.map((item) => item.title)).toContain('Zahnarzt');
  });
});

describe('occasionFeedSchema', () => {
  it('accepts a stored feed', () => {
    const feed = {
      id: 'feed',
      url: 'https://example.org/a.ics',
      setBy: '00000000-0000-4000-8000-000000000001',
      events: [birthday],
    };
    expect(occasionFeedSchema.parse(feed)).toEqual(feed);
  });
});

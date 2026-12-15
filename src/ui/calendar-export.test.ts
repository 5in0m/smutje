// Tests the links and ranges of the calendar export in the interface (T2).
import { describe, expect, it } from 'vitest';
import {
  exportItemUrl,
  exportRangeUrl,
  feedAddress,
  optionsText,
  rangeDays,
  rangeOf,
  webcalAddress,
  OFFERED_CATEGORIES,
} from './calendar-export.ts';

describe('addresses', () => {
  it('builds the feed address and its webcal link', () => {
    const address = feedAddress('https://smutje.example', 'smk_abc-_9');
    expect(address).toBe('https://smutje.example/api/calendar/feed.ics?key=smk_abc-_9');
    expect(webcalAddress(address)).toBe(
      'webcal://smutje.example/api/calendar/feed.ics?key=smk_abc-_9',
    );
    expect(webcalAddress('http://127.0.0.1:4800/x')).toBe('webcal://127.0.0.1:4800/x');
  });
  it('builds download links', () => {
    expect(
      exportRangeUrl('2026-12-01', '2026-12-07', {
        categories: ['meals', 'shopping'],
        details: 'ingredients',
        cookAlarm: true,
      }),
    ).toBe(
      '/api/calendar/export.ics?from=2026-12-01&to=2026-12-07&categories=meals,shopping&details=ingredients&cookAlarm=1',
    );
    expect(exportItemUrl('trip-x-2026-12-05', { details: 'title', cookAlarm: false })).toBe(
      '/api/calendar/export.ics?item=trip-x-2026-12-05&details=title&cookAlarm=0',
    );
  });
});

describe('ranges', () => {
  it('gives week and month of a date', () => {
    expect(rangeOf('week', '2026-12-02', 1, 'weekStart')).toEqual({
      from: '2026-11-30',
      to: '2026-12-06',
    });
    expect(rangeOf('week', '2026-12-16', 1, 'today')).toEqual({
      from: '2026-12-16',
      to: '2026-12-22',
    });
    expect(rangeOf('month', '2026-12-02', 1, 'today')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(rangeOf('month', '2028-02-10', 1, 'today')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
  });
  it('counts days with both ends', () => {
    expect(rangeDays('2026-01-01', '2027-01-01')).toBe(366);
    expect(rangeDays('2026-01-01', '2027-01-02')).toBe(367);
    expect(rangeDays('2026-12-07', '2026-12-01')).toBe(0);
  });
});

describe('optionsText', () => {
  it('names categories, details and the alarm', () => {
    expect(
      optionsText({ categories: ['meals', 'shopping'], details: 'shopping', cookAlarm: true }),
    ).toBe('Speiseplan, Einkauf · Mit Zutaten und Einkaufsliste · Erinnerung „Kochen beginnen“');
  });
});

describe('OFFERED_CATEGORIES', () => {
  it('offers the special days since T3', () => {
    expect(OFFERED_CATEGORIES).toEqual(['meals', 'shopping', 'occasions']);
  });
});

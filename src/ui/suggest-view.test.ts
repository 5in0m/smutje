// Tests the suggestion list's helpers: sentences with names joined, thumbs in German, blocks, at most three reasons, the request (ADR-018).
import { describe, expect, it } from 'vitest';
import { blockText, reasonText, shownReasons, suggestBody } from './suggest-view.ts';

describe('reasonText', () => {
  it('names the special day and, ahead of it, the days (T4)', () => {
    const params = { name: 'Geburtstag', title: 'Geburtstag Anna' };
    expect(reasonText({ code: 'occasion', points: 30, params: { ...params, days: 0 } })).toBe(
      'Passt zu Geburtstag: Geburtstag Anna',
    );
    expect(reasonText({ code: 'occasion', points: 30, params: { ...params, days: 5 } })).toBe(
      'Passt zu Geburtstag: Geburtstag Anna (in 5 Tagen)',
    );
  });

  it('joins the first two foods and names', () => {
    expect(
      reasonText({ code: 'expiring', points: 60, params: { food: 'Spinat', food2: 'Kürbis' } }),
    ).toBe('Spinat und Kürbis läuft bald ab');
    expect(
      reasonText({ code: 'dislike', points: -25, params: { name: 'Anna', food: 'Zwiebel' } }),
    ).toBe('Anna mag Zwiebel nicht');
    expect(
      reasonText({ code: 'favorite', points: 10, params: { name: 'Anna', name2: 'Ben' } }),
    ).toBe('Lieblingsrezept von Anna und Ben');
  });

  it('writes numbers the German way', () => {
    expect(reasonText({ code: 'stars', points: 10, params: { count: 1, of: 2 } })).toBe(
      '👍 1 von 2',
    );
    expect(reasonText({ code: 'pantry', points: 20, params: { n: 2, m: 2 } })).toBe(
      '2 von 2 Zutaten im Vorrat',
    );
    expect(reasonText({ code: 'too-soon', points: -30, params: { n: 4 } })).toBe(
      'gab es vor 4 Tagen',
    );
  });

  it('writes the reasons of replanning with the short day', () => {
    expect(
      reasonText({ code: 'moved', points: -1, params: { title: 'Lasagne', day: '2026-11-26' } }),
    ).toBe('Lasagne → Do., 26.11.');
    expect(reasonText({ code: 'dropped', points: -2, params: { title: 'Lasagne' } })).toBe(
      'Lasagne fällt weg',
    );
    expect(reasonText({ code: 'replacement', points: 0, params: { title: 'Lasagne' } })).toBe(
      'statt Lasagne',
    );
    expect(
      reasonText({ code: 'expiring', points: -5, params: { food: 'Spinat', date: '2026-11-25' } }),
    ).toBe('Spinat läuft am 25.11. ab');
  });

  it('names the day a leftover keeps until (M4)', () => {
    expect(reasonText({ code: 'leftover', points: 80, params: { date: '2026-11-23' } })).toBe(
      'Rest, haltbar bis 23.11.',
    );
  });
});

describe('blockText', () => {
  it('names person, food and minutes', () => {
    expect(blockText({ code: 'veto', params: { name: 'Ben' } })).toBe('Ben mag das nicht');
    expect(blockText({ code: 'unavailable', params: { food: 'Spargel' } })).toBe(
      'Spargel gibt es gerade kaum',
    );
    expect(blockText({ code: 'too-long', params: { n: 40, m: 30 } })).toBe(
      'dauert 40 Minuten, Zeit: 30',
    );
    expect(blockText({ code: 'fixed-basis', params: {} })).toBe('feste Menge (z. B. Kuchen)');
  });
});

describe('shownReasons', () => {
  it('keeps at most three with a text', () => {
    const reasons = [
      { code: 'expiring' as const, points: 30, params: { food: 'Spinat' } },
      { code: 'pantry' as const, points: 20, params: { n: 1, m: 2 } },
      { code: 'season' as const, points: 15, params: { food: 'Kürbis' } },
      { code: 'review' as const, points: 0, params: {} },
    ];
    expect(shownReasons(reasons).map((r) => r.code)).toEqual(['expiring', 'pantry', 'season']);
  });

  it('shows a health penalty first when it outweighs the plus points (P43)', () => {
    const reasons = [
      { code: 'too-much-meat' as const, points: -6, params: { n: 2 } },
      { code: 'season' as const, points: 2, params: { food: 'Kürbis' } },
      { code: 'pantry' as const, points: 3, params: { n: 1, m: 2 } },
    ];
    expect(shownReasons(reasons).map((r) => r.code)).toEqual(['too-much-meat', 'season', 'pantry']);
  });

  it('hides a health penalty that the plus points outweigh (P43)', () => {
    const reasons = [
      { code: 'too-much-meat' as const, points: -4, params: { n: 2 } },
      { code: 'expiring' as const, points: 3, params: { food: 'Spinat' } },
      { code: 'favorite' as const, points: 2, params: { name: 'Anna' } },
    ];
    expect(shownReasons(reasons).map((r) => r.code)).toEqual(['expiring', 'favorite']);
  });

  it('hides a health penalty on a tie with the plus points (P43)', () => {
    const reasons = [
      { code: 'too-much-fish' as const, points: -5, params: { n: 2 } },
      { code: 'expiring' as const, points: 5, params: { food: 'Spinat' } },
    ];
    expect(shownReasons(reasons).map((r) => r.code)).toEqual(['expiring']);
  });

  it('keeps a non-health penalty as before (P43)', () => {
    const reasons = [{ code: 'dislike' as const, points: -3, params: { name: 'Anna' } }];
    expect(shownReasons(reasons).map((r) => r.code)).toEqual(['dislike']);
  });
});

describe('suggestBody', () => {
  const form = { date: '2026-11-24', mealId: 'abend', persons: '2', personIds: undefined };
  it('asks by hand for five, with persons and the entry', () => {
    expect(suggestBody(form, 'e1', 5)).toEqual({
      date: '2026-11-24',
      mealId: 'abend',
      mode: 'manual',
      offset: 5,
      limit: 5,
      persons: 2,
      entryId: 'e1',
    });
  });
  it('leaves out persons that are not a number and passes who eats', () => {
    expect(suggestBody({ ...form, persons: 'x', personIds: ['p1'] }, undefined, 0)).toEqual({
      date: '2026-11-24',
      mealId: 'abend',
      mode: 'manual',
      offset: 0,
      limit: 5,
      personIds: ['p1'],
    });
  });
});

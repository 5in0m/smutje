// Tests the helpers of „Frag Smutje“: the next free place ticked, a proposal to review, a pure answer as text, the messages of errors (M6, ADR-039).
import { describe, expect, it } from 'vitest';
import { askErrorText, askOutcome, defaultPicked } from './ask-view.ts';
import { de } from './i18n/de.ts';

const ID = '00000000-0000-4000-8000-000000000001';
const base = { ok: true as const, version: null, proposal: null, comment: null, dropped: 0 };

describe('defaultPicked', () => {
  it('ticks the first free place only', () => {
    const places = [
      { date: '2026-11-25', mealId: 'abend' },
      { date: '2026-11-26', mealId: 'abend' },
    ];
    expect(defaultPicked(places)).toEqual(['2026-11-25/abend']);
    expect(defaultPicked([])).toEqual([]);
  });
});

describe('askOutcome', () => {
  it('reviews a stored proposal and counts what did not fit', () => {
    expect(askOutcome({ ...base, id: ID, version: 1, comment: 'Ohne Pasta.', dropped: 1 })).toEqual(
      {
        kind: 'review',
        id: ID,
        comment: 'Ohne Pasta.',
        note: '1 Vorschläge der KI passten nicht und fehlen.',
      },
    );
  });

  it('shows a pure answer as text, nothing at all as ask.none', () => {
    expect(askOutcome({ ...base, id: null, comment: 'Mach eine Suppe.' })).toEqual({
      kind: 'text',
      text: 'Mach eine Suppe.',
      note: undefined,
    });
    expect(askOutcome({ ...base, id: null })).toMatchObject({ kind: 'text', text: de.ask.none });
  });

  it('names a failed AI', () => {
    expect(askOutcome({ ok: false, reason: 'timeout' })).toEqual({
      kind: 'error',
      text: de.ask.failed,
    });
  });
});

describe('askErrorText', () => {
  const invalid = (code: string) => ({
    error: 'invalid',
    findings: [{ level: 'error', path: 'x', code }],
  });
  it('says the switch is off, no place is left, or the network failed', () => {
    expect(askErrorText(422, invalid('ai-planning-off'))).toBe(de.ask.off);
    expect(askErrorText(422, invalid('no-slots'))).toBe(de.ask.none);
    expect(askErrorText(0, undefined)).toBe(de.errors.network);
  });
});

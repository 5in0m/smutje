// Tests the .ics import on an in-memory store: preview with duplicates and guessed kinds, taking 3 of 5, undo removes all 3, wrong picks (T5).
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher } from '../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../storage/sqlite/database.ts';
import { createDocumentStore } from '../storage/sqlite/document-store.ts';
import { migrations } from '../storage/sqlite/migrations.ts';
import { importOccasions, previewIcs } from './calendar-import.ts';
import type { CommandContext } from './context.ts';
import { createOccasion, listOccasions } from './occasions.ts';
import { getSettings } from './settings.ts';
import { undoTx } from './undo.ts';

const ID = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const event = (summary: string, start: string, extra = ''): string =>
  `BEGIN:VEVENT\r\nSUMMARY:${summary}\r\nDTSTART;VALUE=DATE:${start}\r\n${extra}END:VEVENT\r\n`;
const ics = [
  'BEGIN:VCALENDAR\r\n',
  event('Geburtstag Erika', '19800315', 'RRULE:FREQ=YEARLY\r\n'),
  event('Sommerfest', '20260704'),
  event('Zahnarzt', '20261210'),
  event('Mitbringparty bei Max', '20261212'),
  event('Weihnachtsfeier', '20261218'),
  'END:VCALENDAR\r\n',
].join('');

let store: DocumentStore;
let ctx: CommandContext;
let n: number;

beforeEach(() => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  store = createDocumentStore(db, { cipher: createDataCipher(new Uint8Array(32).fill(4)) });
  n = 0;
  ctx = { by: ID(900), now: '2026-12-02T10:00:00.000Z', newId: () => ID((n += 1)) };
});

describe('previewIcs', () => {
  it('guesses the kind and marks what is already there', () => {
    const made = createOccasion(store, ctx, {
      title: 'Zahnarzt',
      typeId: 'eigener',
      date: '2026-12-10',
      repeat: 'once',
    });
    expect(made.ok).toBe(true);
    const preview = previewIcs(store, ics, getSettings(store));
    if ('error' in preview) throw new Error(preview.error);
    expect(preview.events.map((e) => [e.title, e.typeId, e.duplicate])).toEqual([
      ['Geburtstag Erika', 'geburtstag', false],
      ['Sommerfest', 'eigener', false],
      ['Zahnarzt', 'eigener', true],
      ['Mitbringparty bei Max', 'mitbringparty', false],
      ['Weihnachtsfeier', 'weihnachten', false],
    ]);
    expect(preview.events[0]).toMatchObject({ index: 0, date: '1980-03-15', repeat: 'yearly' });
  });

  it('marks an event whose Smutje key points to an own occasion', () => {
    const made = createOccasion(store, ctx, {
      title: 'Feier',
      typeId: 'feier',
      date: '2026-12-20',
      repeat: 'once',
    });
    if (!made.ok) throw new Error('create');
    const text = `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:occasion-${made.value.id}-2026-12-20@smutje\r\nSUMMARY:Anders\r\nDTSTART;VALUE=DATE:20261221\r\nX-SMUTJE-KIND:occasion\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
    const preview = previewIcs(store, text, getSettings(store));
    if ('error' in preview) throw new Error(preview.error);
    expect(preview.events[0]?.duplicate).toBe(true);
  });

  it('passes on the errors of the reader', () => {
    expect(previewIcs(store, 'kein Kalender', getSettings(store))).toEqual({ error: 'not-ical' });
  });
});

describe('importOccasions', () => {
  it('takes 3 of 5 in one command, and undo removes all 3', () => {
    const result = importOccasions(store, ctx, {
      text: ics,
      picks: [
        { index: 0, typeId: 'geburtstag' },
        { index: 3, typeId: 'mitbringparty' },
        { index: 4, typeId: 'feier' },
      ],
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.count).toBe(3);
    const titles = listOccasions(store).occasions.map((o) => [o.occasion.title, o.occasion.typeId]);
    expect(titles).toEqual([
      ['Geburtstag Erika', 'geburtstag'],
      ['Mitbringparty bei Max', 'mitbringparty'],
      ['Weihnachtsfeier', 'feier'],
    ]);
    expect(listOccasions(store).occasions[0]?.occasion.repeat).toBe('yearly');
    expect(undoTx(store, ctx, result.value.tx).ok).toBe(true);
    expect(listOccasions(store).occasions).toEqual([]);
  });

  it('refuses unknown indexes and kinds and writes nothing', () => {
    const result = importOccasions(store, ctx, {
      text: ics,
      picks: [
        { index: 9, typeId: 'eigener' },
        { index: 1, typeId: 'gibt-es-nicht' },
      ],
    });
    expect(result).toEqual({
      ok: false,
      reason: 'invalid',
      findings: [
        { level: 'error', path: 'picks.0.index', code: 'index' },
        { level: 'error', path: 'picks.1.typeId', code: 'unknown-type' },
      ],
    });
    expect(listOccasions(store).occasions).toEqual([]);
  });

  it('refuses an empty choice and a file that is no calendar', () => {
    expect(importOccasions(store, ctx, { text: ics, picks: [] }).ok).toBe(false);
    const bad = importOccasions(store, ctx, {
      text: 'x',
      picks: [{ index: 0, typeId: 'eigener' }],
    });
    expect(bad).toMatchObject({ ok: false, findings: [{ code: 'not-ical' }] });
  });
});

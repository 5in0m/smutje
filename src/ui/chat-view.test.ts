// Tests the helpers of „Mit eigenem Chat planen“: the evenings ticked at first and the sentences for failures (Z4).
import { expect, it } from 'vitest';
import { chatPlaces, contextErrorText, defaultChatPicked, pasteErrorText } from './chat-view.ts';
import { de } from './i18n/de.ts';
import { defaultSettings } from '../domain/model/settings.ts';

const failure = (...findings: { path: string; code: string }[]) => ({
  error: 'invalid',
  findings: findings.map((f) => ({ level: 'error', ...f })),
});

it('offers the free places of 7 days and ticks the evenings', () => {
  const places = chatPlaces(
    [{ date: '2026-11-25', mealId: 'abend' }],
    defaultSettings,
    '2026-11-25',
  );
  expect(places.every((p) => p.date >= '2026-11-25' && p.date <= '2026-12-01')).toBe(true);
  expect(places).not.toContainEqual({ date: '2026-11-25', mealId: 'abend' });
  const picked = defaultChatPicked(places);
  expect(picked).toHaveLength(6);
  expect(picked[0]).toBe('2026-11-26/abend');
});

it('says what is wrong with a pasted answer', () => {
  expect(pasteErrorText(422, failure({ path: '', code: 'no-json' }))).toBe(
    de.chat.error['no-json'],
  );
  expect(pasteErrorText(422, failure({ path: '', code: 'too-many-proposals' }))).toBe(
    de.chat.error['too-many-proposals'],
  );
  expect(
    pasteErrorText(
      422,
      failure({ path: 'changes.0.date', code: 'invalid' }, { path: 'format', code: 'invalid' }),
    ),
  ).toBe('Das JSON passt nicht zum Format: changes.0.date, format');
  expect(pasteErrorText(0, undefined)).toBe(de.errors.network);
  expect(pasteErrorText(422, failure({ path: '', code: 'unbekannt' }))).toBe(de.errors.network);
});

it('says why no text came', () => {
  expect(contextErrorText(422, failure({ path: 'slots', code: 'no-slots' }))).toBe(de.ask.none);
  expect(contextErrorText(0, undefined)).toBe(de.errors.network);
});

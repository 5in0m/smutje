// Tests filling placeholders in interface texts (ADR-001).
import { expect, it } from 'vitest';
import { AISLES } from '../../domain/model/schema.ts';
import { de, fill } from './de.ts';

it('fills placeholders and leaves unknown ones', () => {
  expect(fill(de.today.greetings[0] as string, { name: 'Crew' })).toBe('Moin, Crew!');
  expect(fill(de.login.tooMany, { minutes: 15 })).toBe(
    'Zu viele Versuche. Bitte warte 15 Minuten.',
  );
  expect(fill('{a} {b}', { a: 1 })).toBe('1 {b}');
});

it('has greetings with one name each, no duplicates and no „Moin Moin“', () => {
  const list = de.today.greetings;
  expect(new Set(list).size).toBe(list.length);
  for (const entry of list) {
    expect(entry.split('{name}')).toHaveLength(2);
    expect(entry.endsWith('!')).toBe(true);
    expect(entry.startsWith('Moin Moin')).toBe(false);
  }
});

it('has a text for every aisle', () => {
  for (const aisle of AISLES) expect(de.aisles[aisle], aisle).toMatch(/\S/);
});

/** Every text under `tips`, with its path. */
function tipTexts(node: unknown, path = 'tips'): [string, string][] {
  if (typeof node === 'string') return [[path, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    tipTexts(value, `${path}.${key}`),
  );
}

it('keeps every tip to one sentence of at most 90 characters (ADR-050)', () => {
  const texts = tipTexts(de.tips);
  expect(texts.length).toBeGreaterThan(30);
  for (const [path, text] of texts) {
    expect(text.length, path).toBeLessThanOrEqual(90);
    expect(text, path).toMatch(/^[A-ZÄÖÜ]/);
    expect(text.endsWith('.'), path).toBe(true);
    expect(text, path).not.toMatch(/[Kk]lick/);
  }
});

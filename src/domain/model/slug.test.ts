// Tests ids made from names: umlauts, separators, length, fallback and collisions (ARCHITECTURE.md §6, ADR-008).
import { describe, expect, it } from 'vitest';
import { slugSchema } from './schema.ts';
import { slugFromName } from './slug.ts';

const none = new Set<string>();

describe('slugFromName', () => {
  it('lowercases a plain name', () => {
    expect(slugFromName('Abendbrot', none, 'x')).toBe('abendbrot');
  });

  it('adds -2, -3 … on a collision', () => {
    expect(slugFromName('Abendbrot', new Set(['abendbrot']), 'x')).toBe('abendbrot-2');
    expect(slugFromName('Abendbrot', new Set(['abendbrot', 'abendbrot-2']), 'x')).toBe(
      'abendbrot-3',
    );
  });

  it('replaces umlauts and ß, joins other runs with one dash and trims', () => {
    expect(slugFromName('  Süße  Grüße! ', none, 'x')).toBe('suesse-gruesse');
    expect(slugFromName('Öl & Äpfel', none, 'x')).toBe('oel-aepfel');
  });

  it('takes the fallback when nothing is left', () => {
    expect(slugFromName('!!!', none, 'mahlzeit')).toBe('mahlzeit');
    expect(slugFromName('', new Set(['mahlzeit']), 'mahlzeit')).toBe('mahlzeit-2');
  });

  it('keeps at most 40 characters', () => {
    expect(slugFromName('a'.repeat(50), none, 'x')).toBe('a'.repeat(40));
    expect(slugFromName('a'.repeat(50), new Set(['a'.repeat(40)]), 'x')).toBe(
      `${'a'.repeat(40)}-2`,
    );
  });

  it('never ends in a dash after cutting', () => {
    const slug = slugFromName(`${'a'.repeat(39)} b`, none, 'x');
    expect(slug).toBe('a'.repeat(39));
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });
});

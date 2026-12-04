// Tests the name normalization for catalog lookup (ADR-009).
import { describe, expect, it } from 'vitest';
import { normalizeName } from './normalize.ts';

describe('normalizeName', () => {
  it.each([
    ['  Rote Zwiebeln (groß) ', 'rote zwiebeln'],
    ['Mehl (Type 405)', 'mehl'],
    ['Olivenöl, nativ', 'olivenöl nativ'],
    ['Salz & Pfeffer', 'salz pfeffer'],
    ['123', ''],
  ])('%j → %j', (input, expected) => {
    expect(normalizeName(input)).toBe(expected);
  });
});

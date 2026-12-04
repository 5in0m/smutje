// Tests the data cipher and key parsing (ADR-007).
import { describe, expect, it } from 'vitest';
import {
  createDataCipher,
  DataKeyError,
  ENCRYPTED_KINDS,
  generateDataKey,
  parseDataKey,
} from './data-cipher.ts';

const zeros = (n: number): Uint8Array => new Uint8Array(n);
const keyA = new Uint8Array(32).fill(1);
const keyB = new Uint8Array(32).fill(2);

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof DataKeyError ? error.code : 'other';
  }
  return undefined;
}

describe('createDataCipher', () => {
  const cipher = createDataCipher(keyA);

  it('round-trips umlauts and one megabyte of text', () => {
    expect(cipher.decrypt(cipher.encrypt('Käse, Grütze & Öl', 'a/b'), 'a/b')).toBe(
      'Käse, Grütze & Öl',
    );
    const big = 'ä'.repeat(500_000);
    expect(cipher.decrypt(cipher.encrypt(big, 'a/b'), 'a/b')).toBe(big);
  });

  it('round-trips an empty text', () => {
    expect(cipher.decrypt(cipher.encrypt('', 'a/b'), 'a/b')).toBe('');
  });

  it('gives different output for the same text', () => {
    expect(cipher.encrypt('x', 'a/b')).not.toBe(cipher.encrypt('x', 'a/b'));
  });

  it('writes enc1.<keyId>.<iv>.<tag>.<data>', () => {
    const parts = cipher.encrypt('x', 'a/b').split('.');
    expect(parts).toHaveLength(5);
    expect(parts[0]).toBe('enc1');
    expect(parts[1]).toBe(cipher.keyId);
    expect(cipher.keyId).toMatch(/^[0-9a-f]{16}$/);
  });

  it('rejects a changed character in the data as corrupt', () => {
    const parts = cipher.encrypt('Hallo Welt', 'a/b').split('.');
    const data = parts[4] ?? '';
    parts[4] = (data.startsWith('A') ? 'B' : 'A') + data.slice(1);
    expect(codeOf(() => cipher.decrypt(parts.join('.'), 'a/b'))).toBe('corrupt');
  });

  it('rejects another context as corrupt', () => {
    expect(codeOf(() => cipher.decrypt(cipher.encrypt('x', 'a/b'), 'a/c'))).toBe('corrupt');
  });

  it('rejects broken formats as corrupt', () => {
    expect(codeOf(() => cipher.decrypt('enc1.' + cipher.keyId, 'a/b'))).toBe('corrupt');
    expect(codeOf(() => cipher.decrypt(`enc1.${cipher.keyId}.AA.AA.AA`, 'a/b'))).toBe('corrupt');
  });

  it('rejects another key and another prefix as wrong-key', () => {
    const other = createDataCipher(keyB);
    expect(codeOf(() => cipher.decrypt(other.encrypt('x', 'a/b'), 'a/b'))).toBe('wrong-key');
    expect(codeOf(() => cipher.decrypt('plain text', 'a/b'))).toBe('wrong-key');
  });

  it('refuses a key of the wrong length', () => {
    expect(() => createDataCipher(new Uint8Array(16))).toThrow(RangeError);
  });

  it('uses the given random source for the IV', () => {
    const fixed = createDataCipher(keyA, zeros);
    expect(fixed.encrypt('x', 'a/b').split('.')[2]).toBe('A'.repeat(16));
  });
});

describe('data keys', () => {
  it('generates 43 characters from fixed random bytes', () => {
    expect(generateDataKey(zeros)).toBe('A'.repeat(43));
  });

  it('generates keys that parseDataKey accepts', () => {
    expect(parseDataKey(generateDataKey())?.length).toBe(32);
  });

  it('rejects 31 and 33 bytes, plus and slash', () => {
    expect(parseDataKey(Buffer.alloc(31).toString('base64url'))).toBeUndefined();
    expect(parseDataKey(Buffer.alloc(33).toString('base64url'))).toBeUndefined();
    expect(parseDataKey('+'.repeat(43))).toBeUndefined();
    expect(parseDataKey('/'.repeat(43))).toBeUndefined();
    expect(parseDataKey('')).toBeUndefined();
  });
});

describe('ENCRYPTED_KINDS', () => {
  it('names every kind with personal data, products, purchases, shopping lists and events, stores, photos, plan proposals, shopping trips or AI settings (ADR-007, ADR-019, ADR-012, ADR-013, ADR-014, ADR-029, ADR-038)', () => {
    expect([...ENCRYPTED_KINDS].sort()).toEqual(
      [
        'ai-config',
        'pantry-item',
        'pantry-waste',
        'person',
        'photo',
        'plan-entry',
        'plan-proposal',
        'product',
        'purchase',
        'rating',
        'shopping-event',
        'shopping-list',
        'shopping-trip',
        'occasion',
        'occasion-feed',
        'connection',
        'calendar-sync',
        'calendar-change',
        'store',
      ].sort(),
    );
  });
});

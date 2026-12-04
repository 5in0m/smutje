// Tests the schemas of the AI settings and the key hint (ADR-029).
import { describe, expect, it } from 'vitest';
import { aiEndpointSchema, aiModelSchema, keyHint } from './config.ts';

describe('aiEndpointSchema', () => {
  it.each([
    'https://openrouter.ai/api/v1',
    'https://example.invalid/v1',
    'https://example.invalid:443/v1',
  ])('accepts %s', (baseUrl) => {
    expect(aiEndpointSchema.safeParse({ baseUrl }).success).toBe(true);
  });

  it.each([
    'http://openrouter.ai/api/v1',
    'https://user:pw@openrouter.ai/api/v1',
    'https://user@openrouter.ai/api/v1',
    'https://openrouter.ai/api/v1?x=1',
    'https://openrouter.ai/api/v1#top',
    'ftp://openrouter.ai',
    'https://example.invalid:8443/v1',
    'kein-url',
    '',
    `https://example.invalid/${'a'.repeat(500)}`,
  ])('rejects %s', (baseUrl) => {
    expect(aiEndpointSchema.safeParse({ baseUrl }).success).toBe(false);
  });

  it('rejects extra fields', () => {
    expect(aiEndpointSchema.safeParse({ baseUrl: 'https://a.invalid', x: 1 }).success).toBe(false);
  });
});

describe('aiModelSchema', () => {
  const model = {
    id: 'a/b',
    name: 'B',
    inputMicroUsdPerMTok: 100000,
    outputMicroUsdPerMTok: 500000,
    priceKnown: true,
    images: true,
  };

  it('accepts whole prices and rejects fractions and negatives', () => {
    expect(aiModelSchema.safeParse(model).success).toBe(true);
    expect(aiModelSchema.safeParse({ ...model, inputMicroUsdPerMTok: 0.5 }).success).toBe(false);
    expect(aiModelSchema.safeParse({ ...model, outputMicroUsdPerMTok: -1 }).success).toBe(false);
  });
});

describe('keyHint', () => {
  it('shows the last 4 characters of a long key and nothing of a short one', () => {
    expect(keyHint('sk-or-v1-erfunden-1234')).toBe('…1234');
    expect(keyHint('abcdefghijkl')).toBe('…ijkl');
    expect(keyHint('abcdefghijk')).toBe('…');
  });
});

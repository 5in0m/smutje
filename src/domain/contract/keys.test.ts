// Tests the formats of the API keys (ADR-032).
import { describe, expect, it } from 'vitest';
import { apiKeyView, createKeyRequest, createKeyResponse, listKeysResponse } from './keys.ts';

const view = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Kurzbefehl',
  template: 'shortcut-import',
  hint: 'smk_abcd…',
  createdAt: '2026-11-19T10:00:00.000Z',
  lastUsedAt: null,
};

describe('apiKeyView', () => {
  it('takes a key with and without login', () => {
    expect(apiKeyView.parse(view)).toEqual(view);
    expect(apiKeyView.parse({ ...view, login: 'crew' })).toEqual({ ...view, login: 'crew' });
  });

  it('refuses extra fields such as the hash', () => {
    expect(apiKeyView.safeParse({ ...view, tokenHash: 'abc' }).success).toBe(false);
  });
});

it('wraps the list and the created key with its secret', () => {
  expect(listKeysResponse.parse({ keys: [view] })).toEqual({ keys: [view] });
  expect(createKeyResponse.safeParse({ key: view, secret: 'smk_x' }).success).toBe(true);
  expect(createKeyResponse.safeParse({ key: view }).success).toBe(false);
});

it('needs name and template as text', () => {
  expect(createKeyRequest.safeParse({ name: '', template: 'x' }).success).toBe(true);
  expect(createKeyRequest.safeParse({ name: 'a' }).success).toBe(false);
  expect(createKeyRequest.safeParse({ name: 'a', template: 'x', scopes: [] }).success).toBe(false);
});

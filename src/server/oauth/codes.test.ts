// Tests the OAuth codes in memory: handed out once, ended ones forgotten (ADR-052).
import { expect, it } from 'vitest';
import type { OAuthCode } from '../../app/oauth.ts';
import { createCodeStore } from './codes.ts';

const code = (expiresAt: string): OAuthCode => ({
  clientId: 'smc_a',
  redirectUri: 'https://claude.ai/api/mcp/auth_callback',
  challenge: 'c',
  resource: undefined,
  accountId: 'a',
  expiresAt,
});

it('hands a code out once', () => {
  const store = createCodeStore(() => Date.parse('2026-11-25T10:00:00.000Z'));
  store.put('h1', code('2026-11-25T10:01:00.000Z'));
  expect(store.take('h1')).toEqual(code('2026-11-25T10:01:00.000Z'));
  expect(store.take('h1')).toBeUndefined();
});

it('forgets ended codes when a new one comes in', () => {
  let now = Date.parse('2026-11-25T10:00:00.000Z');
  const store = createCodeStore(() => now);
  store.put('alt', code('2026-11-25T10:01:00.000Z'));
  now = Date.parse('2026-11-25T10:02:00.000Z');
  store.put('neu', code('2026-11-25T10:03:00.000Z'));
  expect(store.take('alt')).toBeUndefined();
  expect(store.take('neu')).toBeDefined();
});

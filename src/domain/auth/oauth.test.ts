// Tests the allowed redirects, their matching without port on loopback, the PKCE verifier and the form of the tokens (ADR-052).
import { describe, expect, it } from 'vitest';
import {
  isAllowedRedirect,
  isLoopback,
  isPkceVerifier,
  looksLikeAccessToken,
  looksLikeRefreshToken,
  redirectMatches,
} from './oauth.ts';

const BODY = 'abcdEFGH0123456789_-abcdefghijklmnopqrstuvw';

describe('isAllowedRedirect', () => {
  it.each([
    ['https://claude.ai/api/mcp/auth_callback', true],
    ['http://localhost:3118/callback', true],
    ['http://127.0.0.1/callback', true],
    ['http://example.com/cb', false],
    ['https://a.example/cb#x', false],
    ['https://user:pw@a.example/cb', false],
    ['javascript:alert(1)', false],
    ['kein Link', false],
    [`https://a.example/${'x'.repeat(512 - 'https://a.example/'.length)}`, true],
    [`https://a.example/${'x'.repeat(513 - 'https://a.example/'.length)}`, false],
  ])('%s → %j', (uri, allowed) => {
    expect(isAllowedRedirect(uri)).toBe(allowed);
  });
});

describe('redirectMatches', () => {
  it('ignores the port on loopback', () => {
    expect(redirectMatches(['http://localhost/callback'], 'http://localhost:5555/callback')).toBe(
      true,
    );
    expect(redirectMatches(['http://127.0.0.1:1/cb?a=1'], 'http://127.0.0.1:2/cb?a=1')).toBe(true);
  });

  it.each([
    ['another path', ['http://localhost/callback'], 'http://localhost:5555/other'],
    ['another loopback host', ['http://localhost/callback'], 'http://127.0.0.1:5555/callback'],
    ['another query', ['http://localhost/cb?a=1'], 'http://localhost:5555/cb?a=2'],
    [
      'another port on https',
      ['https://claude.ai/api/mcp/auth_callback'],
      'https://claude.ai:444/api/mcp/auth_callback',
    ],
  ])('refuses %s', (_, registered, requested) => {
    expect(redirectMatches(registered, requested)).toBe(false);
  });

  it('takes an exact match', () => {
    const uri = 'https://claude.ai/api/mcp/auth_callback';
    expect(redirectMatches([uri], uri)).toBe(true);
  });
});

it('knows loopback', () => {
  expect(isLoopback('http://localhost:3118/callback')).toBe(true);
  expect(isLoopback('https://localhost/callback')).toBe(false);
  expect(isLoopback('http://example.com/')).toBe(false);
});

it.each([
  [42, false],
  [43, true],
  [128, true],
  [129, false],
])('isPkceVerifier with %i characters → %j', (length, ok) => {
  expect(isPkceVerifier('a~._-'.repeat(30).slice(0, length))).toBe(ok);
});

it('tells access and refresh tokens apart', () => {
  expect(looksLikeAccessToken(`smo_${BODY}`)).toBe(true);
  expect(looksLikeAccessToken(`smr_${BODY}`)).toBe(false);
  expect(looksLikeAccessToken(`smo_${BODY}x`)).toBe(false);
  expect(looksLikeRefreshToken(`smr_${BODY}`)).toBe(true);
  expect(looksLikeRefreshToken(`smk_${BODY}`)).toBe(false);
});

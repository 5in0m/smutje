// Tests creating, clearing and reading the session cookie (ADR-004).
import { describe, expect, it } from 'vitest';
import {
  clearedSessionCookie,
  isSecureRequest,
  readSessionToken,
  sessionCookie,
} from './session-cookie.ts';

describe('sessionCookie', () => {
  it('is HttpOnly and SameSite=Strict for 14 days, Secure only behind https', () => {
    expect(sessionCookie('abc', false)).toBe(
      'smutje_session=abc; Path=/; Max-Age=1209600; HttpOnly; SameSite=Strict',
    );
    expect(sessionCookie('abc', true)).toMatch(/; Secure$/);
    expect(clearedSessionCookie(false)).toBe(
      'smutje_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict',
    );
  });
});

describe('isSecureRequest', () => {
  it.each([
    [{}, undefined, false],
    [{}, 'http://smutje.example.org', false],
    [{}, 'https://smutje.example.org', true],
    [{ 'x-forwarded-proto': 'https' }, undefined, true],
    [{ 'x-forwarded-proto': 'HTTPS, http' }, undefined, true],
    [{ 'x-forwarded-proto': 'http' }, undefined, false],
  ])('headers %j with public url %j → %j', (headers, publicUrl, secure) => {
    expect(isSecureRequest(headers, publicUrl)).toBe(secure);
  });
});

describe('readSessionToken', () => {
  it.each([
    [undefined, undefined],
    ['andere=1', undefined],
    ['andere=1; smutje_session=abc_-9', 'abc_-9'],
    ['smutje_session=', undefined],
    ['smutje_session=a b', undefined],
    ['smutje_session=a;b', 'a'],
  ])('reads %j as %j', (header, token) => {
    expect(readSessionToken(header === undefined ? {} : { cookie: header })).toBe(token);
  });
});
